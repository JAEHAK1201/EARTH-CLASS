/*
 * 데이터 저장소
 * Firebase 모드: 메뉴·카드·문제·설정, 문제 풀이 결과를 Firebase(Firestore)에 저장 → 모든 기기가 같은 화면. (js/fb.js)
 * 미리보기 모드: 서버에 연결되지 않았을 때만, 이 브라우저(localStorage)에 저장.
 */
if (typeof structuredClone !== 'function') window.structuredClone = (o) => JSON.parse(JSON.stringify(o)); // 오래된 사파리용

const Store = (() => {
  const KEY = 'esr-data-v1';

  const ELNINO = { id: 'sim-elnino', section: 'sim', icon: '🌊', title: '엘니뇨 탐구실', unit: '대기와 해양', subjects: ['통합과학'],
    desc: '무역풍부터 표층·심층 해수, 용승, 수온, 기압, 강수량까지 평소와 엘니뇨 때의 변화를 단계별로 따라가고, 교과서 수온 그래프로 확인하고, 평소·엘니뇨·라니냐를 비교하고, 엘니뇨 때 우리나라 겨울이 어떻게 바뀌는지 알아봅니다.', url: 'sims/el-nino/' };

  const QNA_SEC = { id: 'qna', name: '질문방', icon: '💬', kind: 'qna' };

  const SAMPLE = {
    added: [ELNINO.id, 'sec-qna', 'rm-sample-materials'],
    config: {
      title: '재학쌤의 *독한 지구과학 공부방*',
      subtitle: '지구과학의 낭만을 같이 한번 누려봅시다.',
      // 맨 위 탭(메뉴). 이름·아이콘·순서를 관리자 화면에서 바꿀 수 있습니다.
      sections: [
        { id: 'sim', name: '시뮬레이션', icon: '🔭', kind: 'link' },
        { id: 'material', name: '수업자료', icon: '📂', kind: 'file' },
        { id: 'quiz', name: '문제방', icon: '✏️', kind: 'quiz' },
        QNA_SEC,
      ],
      units: ['고체 지구', '대기와 해양', '천체와 우주'],
      grades: ['1학년', '2학년', '3학년'],
      subjects: ['통합과학', '지구과학', '지구시스템과학', '행성우주과학'],
      adminPassword: '1234', // 미리보기 모드 전용. 실제 서버 연결 후에는 구글 시트에서 확인합니다.
    },
    items: [
      ELNINO,
      { id: 's1', section: 'sim', icon: '🌋', title: '판 경계 탐구실', unit: '고체 지구', subjects: ['통합과학', '지구과학'],
        desc: '발산·수렴·보존 경계에서 판이 움직이는 모습과 지형 변화를 관찰합니다.', url: '' },
      { id: 's2', section: 'sim', icon: '☁️', title: '단열 변화와 구름 생성', unit: '대기와 해양', subjects: ['지구시스템과학'],
        desc: '공기 덩어리를 들어 올리며 온도 변화와 상승 응결 고도를 탐구합니다.', url: '' },
      { id: 's3', section: 'sim', icon: '🪐', title: '케플러 법칙 관찰실', unit: '천체와 우주', subjects: ['행성우주과학'],
        desc: '이심률을 바꾸며 행성의 공전 속도와 면적 속도 일정 법칙을 확인합니다.', url: '' },
      { id: 'q1', section: 'quiz', icon: '🌍', title: '판 구조론 기본 문제', unit: '고체 지구', subjects: ['지구과학'],
        desc: '판 경계의 종류와 특징을 확인하는 기본 문제입니다.',
        questions: [
          { type: 'mc', text: '해령이 발달하는 판 경계의 종류는?', choices: ['발산형 경계', '수렴형 경계', '보존형 경계', '열점'], answer: 0,
            explain: '해령은 두 판이 서로 멀어지는 발산형 경계에서 맨틀 물질이 올라와 만들어집니다.' },
          { type: 'mc', text: '해양판이 섭입하는 수렴형 경계에서 화산은 주로 어디에 분포하는가?', choices: ['해구 바로 위', '섭입하는 판 쪽', '섭입당하는(위에 놓인) 판 쪽', '분포하지 않는다'], answer: 2,
            explain: '섭입하는 판이 일정 깊이에 도달해 마그마가 생성되므로, 화산은 섭입당하는(위에 놓인) 판 쪽에 분포합니다.' },
          { type: 'mc', text: '산안드레아스 단층은 어떤 경계의 예인가?', choices: ['발산형', '수렴형', '보존형', '해령'], answer: 2,
            explain: '두 판이 서로 어긋나게 미끄러지는 보존형(변환) 경계의 대표적인 예입니다.' },
          { type: 'mc', text: '판 경계에 대한 설명으로 옳은 것만을 <보기>에서 있는 대로 고른 것은?',
            bogi: 'ㄱ. 해령에서는 천발 지진이 주로 발생한다.\nㄴ. 해구에서는 새로운 해양 지각이 생성된다.\nㄷ. 변환 단층에서는 화산 활동이 활발하다.',
            choices: ['ㄱ', 'ㄴ', 'ㄱ, ㄷ', 'ㄴ, ㄷ', 'ㄱ, ㄴ, ㄷ'], answer: 0,
            explain: 'ㄱ. 해령(발산형 경계)에서는 천발 지진이 발생한다. (옳음)\nㄴ. 새로운 해양 지각은 해령에서 생성된다. (틀림)\nㄷ. 변환 단층(보존형 경계)에서는 화산 활동이 거의 없다. (틀림)' },
          { type: 'short', text: '대서양 중앙 해령처럼 판이 생성되는 곳에서 해양 지각의 나이는 해령에서 멀어질수록 어떻게 되는가? (한 단어)', answer: '많아진다',
            accept: ['많아진다', '증가', '늘어난다', '많아짐', '증가한다'],
            explain: '해령에서 새로 생성된 지각이 양쪽으로 이동하므로 해령에서 멀어질수록 나이가 많아집니다.' },
        ] },
    ],
    results: [],
  };

  // 예전에 저장된 데이터에 새 내장 카드·메뉴를 한 번만 넣거나 뺍니다(지운 뒤엔 다시 넣지 않음). 바뀌었으면 true.
  function migrate(d) {
    d.added = d.added || [];
    let changed = false;
    if (!d.added.includes(ELNINO.id)) {
      d.added.push(ELNINO.id); changed = true;
      if (!d.items.some(i => i.id === ELNINO.id)) d.items.unshift(structuredClone(ELNINO));
    }
    if (!d.added.includes('sec-qna')) {
      d.added.push('sec-qna'); changed = true;
      if (!d.config.sections.some(s => s.kind === 'qna')) d.config.sections.push(structuredClone(QNA_SEC));
    }
    // 예전 예시 카드(판 구조론 활동지, 대기 안정도 슬라이드)
    if (!d.added.includes('rm-sample-materials')) {
      d.added.push('rm-sample-materials'); changed = true;
      d.items = d.items.filter(i => i.id !== 'm1' && i.id !== 'm2');
    }
    if (!d.config.grades) { d.config.grades = ['1학년', '2학년', '3학년']; changed = true; }
    return changed;
  }

  /* ---------- 미리보기 모드: 이 브라우저(localStorage)에만 저장 ---------- */
  const loadLocal = () => {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const d = JSON.parse(raw);
        d.results = d.results || [];
        if (migrate(d)) { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch (e) { /* 저장 실패는 무시 */ } }
        return d;
      }
    } catch (e) { /* 손상된 데이터는 예시로 되돌림 */ }
    return structuredClone(SAMPLE);
  };

  /* ---------- Firebase 모드: 모든 기기가 같은 화면 ----------
   * site/main 에 메뉴·카드·설정, quizzes/{id} 에 문제(정답 없음), answers/{id} 에 정답·해설 (js/fb.js)
   * 학생은 문제집을 열 때 그 문제만 받고, 정답·해설은 제출한 뒤에 받습니다.
   * 선생님은 모든 문제집을 정답까지 받아 두고, 고치면 잠깐 모았다가(0.7초) 바뀐 문서만 서버로 보냅니다.
   * 다른 기기에서 고친 내용은 실시간으로 받아 다시 그립니다. */
  const KEYS = ['answer', 'accept', 'explain'];
  let mode = 'preview', db = null, rev = 0, siteExists = false;
  let hooks = {}, serverMats = [];
  let saved = {};          // 선생님: 문제집마다 마지막으로 서버에 저장한 모양 { pub, keys } (JSON 글자)
  let fullLoaded = false;  // 선생님용으로 모든 문제집(정답 포함)을 받았는지

  const waitFB = (ms) => new Promise((res) => {
    if (window.FB) return res(window.FB);
    const t = setTimeout(() => res(null), ms);
    window.addEventListener('fb-ready', () => { clearTimeout(t); res(window.FB); }, { once: true });
  });
  const pubOf = (q) => { const o = { ...q }; KEYS.forEach(k => delete o[k]); return o; };
  const keyOf = (q) => ({ answer: q.answer ?? '', accept: q.accept || [], explain: q.explain || '' });
  const snap = (qs) => ({ pub: JSON.stringify(qs.map(pubOf)), keys: JSON.stringify(qs.map(keyOf)) });
  const metaOf = (it) => { if (!Array.isArray(it.questions)) return { ...it }; const { questions, ...m } = it; return { ...m, qcount: questions.length }; };
  const siteOf = (d) => { const config = { ...d.config }; delete config.adminPassword; return { config, items: d.items.map(metaOf), added: d.added }; };
  const fromSite = (s) => {
    const d = { config: { ...structuredClone(SAMPLE.config), ...structuredClone(s.config || {}) }, items: structuredClone(s.items || []),
      added: structuredClone(s.added || []), results: [] };
    migrate(d);
    return d;
  };
  const quizItems = () => {
    const secs = new Set(db.config.sections.filter(s => s.kind === 'quiz').map(s => s.id));
    return db.items.filter(i => secs.has(i.section));
  };
  const applySite = (s) => { siteExists = !!s; rev = s ? Number(s.rev) || 0 : 0; db = s ? fromSite(s) : loadLocal(); saved = {}; fullLoaded = false; };

  // 선생님: 모든 문제집을 정답까지 받아 둠
  async function loadFull() {
    await Promise.all(quizItems().map(async (it) => {
      if (siteExists) {
        const [pub, keys] = await Promise.all([window.FB.loadQuiz(it.id), window.FB.loadKeys(it.id)]);
        it.questions = pub.map((q, k) => ({ ...q, ...(keys[k] || {}) }));
        saved[it.id] = snap(it.questions);
      } else if (!Array.isArray(it.questions)) it.questions = [];
    }));
    fullLoaded = true;
  }

  let timer = null, pushing = false, again = false, dirty = false;
  const state = (s, msg) => hooks.onSaveState && hooks.onSaveState(s, msg);
  async function push() {
    if (pushing) { again = true; return; }
    const FB = window.FB;
    if (!FB || !FB.isAdmin) return state('error', '선생님 계정으로 로그인해야 저장돼요. 다시 로그인해 주세요.');
    if (!fullLoaded) return state('error', '문제집을 아직 다 불러오지 못했어요. 새로고침한 뒤 다시 고쳐 주세요.');
    pushing = true;
    try {
      const writes = {}, next = {}, ids = new Set();
      db.items.forEach((it) => {
        if (!Array.isArray(it.questions)) return;
        ids.add(it.id);
        const sn = snap(it.questions), old = saved[it.id], w = {};
        if (!old || old.pub !== sn.pub) w.pub = it.questions.map(pubOf);
        if (!old || old.keys !== sn.keys) w.keys = it.questions.map(keyOf);
        if (w.pub || w.keys) writes[it.id] = w;
        next[it.id] = sn;
      });
      Object.keys(saved).forEach((id) => { if (!ids.has(id)) writes[id] = null; }); // 지운 문제집
      rev = await FB.saveSite(siteOf(db), writes, rev);
      siteExists = true; saved = next;
      if (!again) { dirty = false; state('saved'); }
    } catch (e) {
      state('error', e.message === 'CONFLICT' ? '다른 기기에서 먼저 고쳐졌어요. 새로고침(F5)한 뒤 다시 고쳐 주세요.'
        : '서버에 저장하지 못했어요. (' + (e.message || '연결 오류') + ')');
    } finally {
      pushing = false;
      if (again) { again = false; push(); }
    }
  }
  window.addEventListener('beforeunload', (e) => { if (dirty) { e.preventDefault(); e.returnValue = ''; } });

  // 저장: 미리보기는 localStorage, Firebase 모드는 서버로
  const save = () => {
    if (mode !== 'server') {
      try { localStorage.setItem(KEY, JSON.stringify(db)); }
      catch (e) { db = loadLocal(); throw new Error('STORAGE_FULL'); }
      return;
    }
    dirty = true; state('saving');
    clearTimeout(timer); timer = setTimeout(push, 700);
  };
  const uid = () => Math.random().toString(36).slice(2, 9);

  return {
    get mode() { return mode; },
    get fb() { return mode === 'server'; },
    // 처음 한 번. onRemote = 다른 기기에서 고친 내용이 왔을 때, onSaveState = 저장 상태
    async init(h = {}) {
      hooks = h;
      const FB = await waitFB(10000);
      if (!FB) { db = loadLocal(); return; } // Firebase를 못 불러오면 미리보기처럼
      await FB.ready;
      let s;
      try { s = await FB.loadSite(); } catch (e) { db = loadLocal(); return; }
      mode = 'server';
      applySite(s);
      if (!s) {
        // Firebase가 아직 비어 있으면, 예전 서버(구글 Apps Script)에 있던 내용으로 보여 줌.
        // 선생님이 로그인하면 이 내용이 Firebase로 옮겨져요.
        try { const old = await QnaAPI.old('site'); if (old && old.data) db = fromSite(old.data); } catch (e) { /* 없으면 예시 */ }
      }
      if (FB.isAdmin) { try { await loadFull(); } catch (e) { /* 아래에서 다시 */ } }
      FB.watchSite((next) => {
        if (!next || Number(next.rev) === rev || dirty || pushing) return;
        applySite(next);
        (FB.isAdmin ? loadFull() : Promise.resolve()).then(() => hooks.onRemote && hooks.onRemote()).catch(() => {});
      });
    },
    async getConfig() { return structuredClone(db.config); },
    async saveConfig(cfg) { db.config = { ...db.config, ...cfg }; save(); },
    // 학습지는 「수업자료」 맨 앞에 붙입니다. 학생 기기에서도 똑같이 보입니다.
    //  - 관리자 화면에서 끌어다 놓아 올린 것: 구글 드라이브(서버)에 저장 → setServerMaterials()로 받아 둠
    //  - 저장소 파일(materials/list.js + materials/pdf/)에 넣은 것
    setServerMaterials(list) { serverMats = Array.isArray(list) ? list : []; },
    async getItems() {
      const card = (m, url) => ({ id: 'ws-' + m.id, section: 'material', icon: m.icon || '📄', title: m.title, unit: m.unit || '',
        subjects: m.subjects || [], desc: m.desc || '', url, fileType: 'PDF', fixed: true });
      const fromServer = serverMats.map(m => card(m, 'materials/view.html?sid=' + encodeURIComponent(m.id)));
      const fromRepo = (window.MATERIALS || []).map(m => card(m, 'materials/view.html?id=' + encodeURIComponent(m.id)));
      return [...fromServer, ...fromRepo, ...structuredClone(db.items)];
    },
    async getItem(id) { return structuredClone(db.items.find(i => i.id === id) || null); },
    // 학생: 문제집을 열 때 문제만 받기 (정답·해설 없음)
    async ensureQuiz(id) {
      const it = db.items.find(i => i.id === id);
      if (!it || Array.isArray(it.questions)) return;
      it.questions = mode === 'server' && siteExists ? await window.FB.loadQuiz(id) : [];
    },
    async saveItem(item) {
      if (!item.id) { item.id = uid(); db.items.push(item); }
      else {
        const i = db.items.findIndex(x => x.id === item.id);
        if (i >= 0) db.items[i] = item; else db.items.push(item);
      }
      save(); return item;
    },
    async deleteItem(id) { db.items = db.items.filter(i => i.id !== id); save(); },
    async moveItem(id, dir) {
      const it = db.items.find(i => i.id === id);
      const same = db.items.filter(i => i.section === it.section);
      const pos = same.indexOf(it), swap = same[pos + dir];
      if (!swap) return;
      const a = db.items.indexOf(it), b = db.items.indexOf(swap);
      [db.items[a], db.items[b]] = [db.items[b], db.items[a]];
      save();
    },
    // 미리보기 모드의 결과 저장
    async submitResult(r) { db.results.push({ ...r, time: new Date().toISOString() }); save(); },
    // Firebase 모드: 답안 제출 → 정답·해설 받기
    async submitQuiz(r) { return window.FB.submit(r); },
    async getResults() {
      if (mode === 'server') return window.FB.adminResults();
      return structuredClone(db.results);
    },
    async clearResults() { db.results = []; save(); },
    async checkAdmin(pw) { return pw === db.config.adminPassword; }, // 미리보기 모드
    // Firebase 모드: 구글 계정으로 선생님 로그인. 서버가 비어 있으면 지금 보이는 내용으로 시작합니다.
    async adminSignIn() {
      if (!window.FB.isAdmin) await window.FB.signIn();
      if (!window.FB.isAdmin) return false;
      if (!fullLoaded) await loadFull();
      if (!siteExists) { dirty = true; await push(); }
      return true;
    },
    async resetAll() { db = structuredClone(SAMPLE); save(); },
  };
})();
