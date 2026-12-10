/**
 * 재학쌤의 독한 지구과학 공부방 — Firebase(Firestore) 연결
 *
 * 화면 코드(app.js, store.js, qna-api.js)는 window.FB 로만 Firebase를 씁니다.
 * 누가 무엇을 읽고 쓸 수 있는지는 firebase/firestore.rules(보안 규칙)가 서버에서 확인해요.
 *
 * 데이터 모양
 *  site/main        메뉴·카드·설정 (문제집은 제목·문항 수만)        누구나 읽기
 *  quizzes/{id}     문제집의 문제 (정답·해설 없음)                   누구나 읽기
 *  answers/{id}     정답·해설                                       선생님 + 제출한 학생
 *  users/{uid}      학생 학번·이름                                   본인 + 선생님
 *  boards/{id}      질문 게시판                                     누구나 읽기
 *  questions/{id}   질문 (사진 포함)                                 공개된 것 / 본인 / 선생님
 *  qpriv/{id}       질문한 학생 학번·이름                            선생님만
 *  results/{id}     문제 풀이 결과 (학생 답안)                       선생님만
 *  subs/{퀴즈_uid}  제출 표시 (정답을 볼 수 있게 해 줌)
 */
import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged }
  from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js';
import { getFirestore, collection, doc, getDoc, getDocs, setDoc, query, where, limit, onSnapshot,
  runTransaction, writeBatch, serverTimestamp, increment }
  from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js';

const firebaseConfig = {
  apiKey: 'AIzaSyDhsDREBGt5ZpcIxeqZYVkB054mgMyEHhI',
  authDomain: 'dokhan-earth-science.firebaseapp.com',
  projectId: 'dokhan-earth-science',
  storageBucket: 'dokhan-earth-science.firebasestorage.app',
  messagingSenderId: '733325101136',
  appId: '1:733325101136:web:f9170d9d947ec7a3076955',
};
const SCHOOL = /@doksan\.hs\.kr$/i;

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const provider = new GoogleAuthProvider();
provider.setCustomParameters({ prompt: 'select_account' });

const D = (col, id) => doc(db, col, id);
const ms = (v) => (v && typeof v.toMillis === 'function' ? v.toMillis() : Number(v) || 0);
const clean = (o) => JSON.parse(JSON.stringify(o)); // Firestore는 undefined 값을 못 받음
const fail = (msg, extra) => { const e = new Error(msg); Object.assign(e, extra || {}); throw e; };
const friendly = (e) => {
  const c = e && e.code;
  if (c === 'permission-denied') return new Error('권한이 없어요. 학교 계정으로 다시 로그인해 보세요. (너무 빨리 연달아 보냈다면 잠시 뒤 다시 해 주세요)');
  if (c === 'unavailable') return new Error('인터넷 연결이 불안정해요. 잠시 뒤 다시 해 주세요.');
  if (c === 'invalid-argument' && /exceeds|too large|bytes/i.test(e.message)) return new Error('사진이나 그림이 너무 커요. 장수를 줄여 주세요.');
  return e;
};
const guard = (fn) => async (...a) => { try { return await fn(...a); } catch (e) { throw friendly(e); } };

/* ---------------- 로그인 ---------------- */
const S = { user: null, admin: false, profile: null };
let authResolve; const authP = new Promise((r) => (authResolve = r));
const authCbs = [];
onAuthStateChanged(auth, async (u) => {
  S.user = u ? { uid: u.uid, email: String(u.email || '').toLowerCase(), name: u.displayName || '' } : null;
  S.admin = false; S.profile = null;
  if (S.user) {
    try { await getDoc(D('config', 'admin')); S.admin = true; } catch (e) { S.admin = false; }
    if (SCHOOL.test(S.user.email)) {
      try { const s = await getDoc(D('users', S.user.uid)); S.profile = s.exists() ? s.data() : null; } catch (e) { S.profile = null; }
    }
  }
  authResolve();
  authCbs.forEach((cb) => { try { cb(); } catch (e) { /* 무시 */ } });
});
const needUser = () => S.user || fail('로그인이 필요해요', { login: true });
const needProfile = () => { needUser(); return S.profile || fail('학번과 이름을 먼저 적어 주세요', { profile: true }); };

/* ---------------- 질문방 (qna-api.js 의 예전 이름 그대로) ---------------- */
const qcache = new Map(); // 질문 문서 (사진 보여 줄 때 다시 안 받으려고)
const view = (id, q) => ({ id, boardId: q.boardId, createdAt: ms(q.createdAt), title: q.title || '', body: q.body || '',
  images: (q.images || []).length, answer: q.answer || '', answerImages: (q.answerImages || []).length,
  answeredAt: ms(q.answeredAt), public: q.public === true });
const keep = (snap) => { qcache.set(snap.id, snap.data()); return view(snap.id, snap.data()); };
async function boardsList() {
  const s = await getDocs(collection(db, 'boards'));
  return s.docs.map((d) => ({ id: d.id, title: d.data().title || '', grade: d.data().grade || '', order: Number(d.data().order) || 0,
    publicCount: Math.max(0, Number(d.data().publicCount) || 0) })).sort((a, b) => a.order - b.order);
}
const QNA = {
  boards: boardsList,
  async publicList(r) {
    const s = await getDocs(query(collection(db, 'questions'), where('boardId', '==', r.boardId), where('public', '==', true)));
    return s.docs.map(keep).sort((a, b) => (b.answeredAt || b.createdAt) - (a.answeredAt || a.createdAt));
  },
  async ask(r) {
    const u = needUser(), p = needProfile();
    const title = String(r.title || '').trim().slice(0, 80), body = String(r.body || '').trim().slice(0, 3000);
    const images = (r.images || []).slice(0, 3);
    if (!title && !body && !images.length) fail('질문 내용을 적어 주세요');
    const ref = doc(collection(db, 'questions'));
    const b = writeBatch(db);
    b.set(ref, { boardId: r.boardId, uid: u.uid, title, body, images, createdAt: serverTimestamp(),
      answer: '', answerImages: [], answeredAt: null, public: false });
    b.set(D('qpriv', ref.id), { uid: u.uid, sid: p.sid, name: p.name, email: u.email });
    b.set(D('users', u.uid), { lastAsk: serverTimestamp() }, { merge: true });
    await b.commit();
    return { id: ref.id };
  },
  async mine() {
    const u = needUser();
    const [s, boards] = await Promise.all([getDocs(query(collection(db, 'questions'), where('uid', '==', u.uid))), boardsList()]);
    return s.docs.map((d) => { const v = keep(d); const b = boards.find((x) => x.id === v.boardId); return { ...v, boardTitle: b ? b.title : '' }; });
  },
  async image(r) {
    let q = qcache.get(r.qid);
    if (!q) { const s = await getDoc(D('questions', r.qid)); if (!s.exists()) fail('질문을 찾을 수 없어요'); q = s.data(); qcache.set(r.qid, q); }
    const src = (r.kind === 'a' ? q.answerImages : q.images || [])[Number(r.idx) || 0];
    return src || fail('사진이 없어요');
  },
  async adminBoardSave(r) {
    const b = r.board || {};
    const data = { title: String(b.title || '').trim().slice(0, 60) || '새 게시판', grade: String(b.grade || '').slice(0, 10) };
    if (b.id) { await setDoc(D('boards', b.id), data, { merge: true }); return b.id; }
    const list = await boardsList();
    const ref = doc(collection(db, 'boards'));
    await setDoc(ref, { ...data, order: list.length ? Math.max(...list.map((x) => x.order)) + 1 : 1, publicCount: 0 });
    return ref.id;
  },
  async adminBoardMove(r) {
    const list = await boardsList();
    const i = list.findIndex((x) => x.id === r.id), j = i + (r.dir < 0 ? -1 : 1);
    if (i < 0 || j < 0 || j >= list.length) return false;
    [list[i], list[j]] = [list[j], list[i]];
    const b = writeBatch(db); list.forEach((x, k) => b.set(D('boards', x.id), { order: k + 1 }, { merge: true })); await b.commit();
    return true;
  },
  async adminBoardDelete(r) {
    const s = await getDocs(query(collection(db, 'questions'), where('boardId', '==', r.id), limit(1)));
    if (!s.empty) fail('이 게시판에 질문이 있어요. 질문을 먼저 지워 주세요.');
    const b = writeBatch(db); b.delete(D('boards', r.id)); await b.commit();
    return true;
  },
  async adminList(r) {
    const [qs, ps] = await Promise.all([getDocs(collection(db, 'questions')), getDocs(collection(db, 'qpriv'))]);
    const priv = new Map(ps.docs.map((d) => [d.id, d.data()]));
    return qs.docs.map(keep).filter((q) => !r.boardId || q.boardId === r.boardId)
      .map((q) => { const p = priv.get(q.id) || {}; return { ...q, sid: String(p.sid || ''), name: String(p.name || ''), code: '' }; })
      .sort((a, b) => b.createdAt - a.createdAt);
  },
  async adminAnswer(r) {
    const s = await getDoc(D('questions', r.qid)); if (!s.exists()) fail('질문을 찾을 수 없어요');
    const q = s.data(), keepIdx = (r.keep || []).map(Number);
    const answerImages = (q.answerImages || []).filter((_, i) => keepIdx.includes(i)).concat(r.images || []);
    if (answerImages.length > 3) fail('답변 사진은 3장까지예요');
    const answer = String(r.answer || '').trim().slice(0, 5000);
    const has = !!(answer || answerImages.length);
    const upd = { answer, answerImages, answeredAt: has ? serverTimestamp() : null };
    const b = writeBatch(db);
    if (!has && q.public) { upd.public = false; b.set(D('boards', q.boardId), { publicCount: increment(-1) }, { merge: true }); }
    b.set(D('questions', r.qid), upd, { merge: true });
    await b.commit();
    return QNA._admin(r.qid);
  },
  async adminPublic(r) {
    const s = await getDoc(D('questions', r.qid)); if (!s.exists()) fail('질문을 찾을 수 없어요');
    const q = s.data(), pub = !!r.public;
    if (pub && !q.answer && !(q.answerImages || []).length) fail('답변을 먼저 저장해 주세요');
    if (pub !== (q.public === true)) {
      const b = writeBatch(db);
      b.set(D('questions', r.qid), { public: pub }, { merge: true });
      b.set(D('boards', q.boardId), { publicCount: increment(pub ? 1 : -1) }, { merge: true });
      await b.commit();
    }
    return QNA._admin(r.qid);
  },
  async adminDelete(r) {
    const s = await getDoc(D('questions', r.qid)); if (!s.exists()) return true;
    const b = writeBatch(db);
    b.delete(D('questions', r.qid)); b.delete(D('qpriv', r.qid));
    if (s.data().public === true) b.set(D('boards', s.data().boardId), { publicCount: increment(-1) }, { merge: true });
    await b.commit(); qcache.delete(r.qid);
    return true;
  },
  async _admin(qid) {
    const [s, p] = await Promise.all([getDoc(D('questions', qid)), getDoc(D('qpriv', qid))]);
    const pd = p.exists() ? p.data() : {};
    return { ...keep(s), sid: String(pd.sid || ''), name: String(pd.name || ''), code: '' };
  },
};

/* ---------------- 바깥에 내놓는 것 ---------------- */
window.FB = {
  ready: authP,
  get user() { return S.user; },
  get isAdmin() { return S.admin; },
  get profile() { return S.profile; },
  isSchool: (email) => SCHOOL.test(String(email || '')),
  onAuth(cb) { authCbs.push(cb); },
  // 로그인: 학교 계정만 받음 (선생님 계정은 예외)
  signIn: guard(async () => {
    await signInWithPopup(auth, provider);
    await new Promise((r) => setTimeout(r, 0));
    const u = auth.currentUser;
    const email = String((u && u.email) || '').toLowerCase();
    // onAuthStateChanged 가 관리자·학번 확인을 끝낼 때까지 기다림
    for (let k = 0; k < 50 && (!S.user || S.user.email !== email); k++) await new Promise((r) => setTimeout(r, 100));
    if (!S.admin && !SCHOOL.test(email)) { await signOut(auth); fail('학교 계정(@doksan.hs.kr)으로 로그인해 주세요'); }
    return S.user;
  }),
  signOut: () => signOut(auth),
  saveProfile: guard(async ({ sid, name }) => {
    const u = needUser();
    sid = String(sid || '').trim().slice(0, 20); name = String(name || '').trim().slice(0, 20);
    if (!sid || !name) fail('학번과 이름을 적어 주세요');
    await setDoc(D('users', u.uid), { sid, name, email: u.email }, { merge: true });
    S.profile = { ...(S.profile || {}), sid, name, email: u.email };
    return S.profile;
  }),

  // 사이트 내용
  loadSite: guard(async () => { const s = await getDoc(D('site', 'main')); return s.exists() ? s.data() : null; }),
  watchSite(cb) { return onSnapshot(D('site', 'main'), (s) => cb(s.exists() ? s.data() : null), () => {}); },
  loadQuiz: guard(async (id) => { const s = await getDoc(D('quizzes', id)); return s.exists() ? s.data().questions || [] : []; }),
  loadKeys: guard(async (id) => { const s = await getDoc(D('answers', id)); return s.exists() ? s.data().keys || [] : []; }),
  // writes: { 퀴즈id: { pub?, keys? } | null(지움) }. baseRev 가 서버 버전과 다르면 CONFLICT
  saveSite: guard(async (site, writes, baseRev) => runTransaction(db, async (tx) => {
    const s = await tx.get(D('site', 'main'));
    const cur = s.exists() ? Number(s.data().rev) || 0 : 0;
    if (cur !== baseRev) fail('CONFLICT');
    for (const [id, w] of Object.entries(writes)) {
      if (w === null) { tx.delete(D('quizzes', id)); tx.delete(D('answers', id)); continue; }
      if (w.pub) tx.set(D('quizzes', id), { questions: clean(w.pub) });
      if (w.keys) tx.set(D('answers', id), { keys: clean(w.keys) });
    }
    tx.set(D('site', 'main'), { ...clean(site), rev: cur + 1, updatedAt: serverTimestamp() });
    return cur + 1;
  })),

  // 문제 제출 → 정답·해설 받기
  submit: guard(async ({ quizId, quizTitle, answers, total }) => {
    const u = needUser(), p = needProfile();
    const b = writeBatch(db);
    b.set(doc(collection(db, 'results')), { uid: u.uid, email: u.email, sid: p.sid, name: p.name, quizId,
      quizTitle: String(quizTitle || '').slice(0, 100), answers: answers.map((a) => String(a).slice(0, 300)), total, time: serverTimestamp() });
    b.set(D('subs', quizId + '_' + u.uid), { uid: u.uid, quizId, at: serverTimestamp() });
    b.set(D('users', u.uid), { lastSubmit: serverTimestamp() }, { merge: true });
    await b.commit();
    const s = await getDoc(D('answers', quizId));
    return s.exists() ? s.data().keys || [] : [];
  }),
  adminResults: guard(async () => {
    const s = await getDocs(collection(db, 'results'));
    return s.docs.map((d) => ({ ...d.data(), time: ms(d.data().time) })).sort((a, b) => a.time - b.time);
  }),

  // 질문방
  qna: (action, data) => { const fn = QNA[action]; if (!fn) return Promise.reject(new Error('알 수 없는 요청이에요')); return guard(fn)(data || {}); },

  // 기존(구글 Apps Script) 데이터 옮기기: 선생님만
  importData: guard(async ({ boards = [], questions = [], results = [] }) => {
    let n = 0;
    const flush = async (ops) => { for (let i = 0; i < ops.length; i += 400) { const b = writeBatch(db); ops.slice(i, i + 400).forEach((f) => f(b)); await b.commit(); } };
    const ops = [];
    boards.forEach((x) => ops.push((b) => b.set(D('boards', 'old-' + x.id), { title: x.title || '', grade: x.grade || '', order: Number(x.order) || 0, publicCount: Number(x.publicCount) || 0 })));
    questions.forEach((q) => {
      ops.push((b) => b.set(D('questions', 'old-' + q.id), { boardId: 'old-' + q.boardId, uid: '', title: q.title || '', body: q.body || '',
        images: q.imageData || [], createdAt: new Date(Number(q.createdAt) || Date.now()), answer: q.answer || '', answerImages: q.answerImageData || [],
        answeredAt: q.answeredAt ? new Date(Number(q.answeredAt)) : null, public: q.public === true }));
      ops.push((b) => b.set(D('qpriv', 'old-' + q.id), { uid: '', sid: String(q.sid || ''), name: String(q.name || ''), email: '' }));
    });
    results.forEach((r, k) => ops.push((b) => b.set(D('results', 'old-' + k), { uid: '', email: '', sid: String(r.sid || ''), name: String(r.name || ''),
      quizId: String(r.quizId || ''), quizTitle: String(r.quizTitle || ''), answers: (r.answers || []).map(String), total: Number(r.total) || 0,
      score: Number(r.score) || 0, time: new Date(Number(r.time) || Date.parse(r.time) || Date.now()) })));
    n = ops.length; await flush(ops);
    return n;
  }),
};
window.dispatchEvent(new Event('fb-ready'));
