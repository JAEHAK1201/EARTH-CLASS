// 시험용 가짜 Firebase (app · auth · firestore 를 한 파일로). 데이터와 접속 계정은 부모 창(window.parent)에 둠.
// firebase/firestore.rules 와 같은 검사를 JS 로 흉내 내서, 화면 코드가 규칙에 막히는 읽기·쓰기를 하는지 확인함.
const P = window.parent;
const COLS = ['config', 'site', 'quizzes', 'answers', 'users', 'boards', 'questions', 'qpriv', 'results', 'subs'];
P.__DB = P.__DB || {};
COLS.forEach((c) => (P.__DB[c] = P.__DB[c] || {}));
P.__DENIED = P.__DENIED || [];
P.__READS = P.__READS || 0;
const DB = P.__DB;
const TEACHER = 'teacher@doksan.hs.kr';
const clone = (o) => (o === undefined ? undefined : JSON.parse(JSON.stringify(o)));
let seq = 0; const autoId = () => 'f' + Date.now().toString(36) + (seq++).toString(36) + Math.random().toString(36).slice(2, 5);
const deny = (msg) => { const e = new Error('Missing or insufficient permissions. (' + msg + ')'); e.code = 'permission-denied'; P.__DENIED.push(e.message); return e; };

/* ---------- app / auth ---------- */
export const initializeApp = () => ({});
const auth = { currentUser: null, cbs: [] };
export const getAuth = () => auth;
export class GoogleAuthProvider { setCustomParameters() {} }
const mk = (e) => (e ? { uid: 'uid-' + e.replace(/[^a-z0-9]/gi, '_'), email: e, emailVerified: true, displayName: e.split('@')[0] } : null);
auth.currentUser = mk(P.__USER);
export const onAuthStateChanged = (a, cb) => { auth.cbs.push(cb); setTimeout(() => cb(auth.currentUser), 0); return () => {}; };
export async function signInWithPopup() {
  if (!P.__NEXT) { const e = new Error('popup closed'); e.code = 'auth/popup-closed-by-user'; throw e; }
  P.__USER = P.__NEXT; auth.currentUser = mk(P.__USER); auth.cbs.forEach((cb) => cb(auth.currentUser)); P.__onUser && P.__onUser();
}
export async function signOut() { P.__USER = null; auth.currentUser = null; auth.cbs.forEach((cb) => cb(null)); P.__onUser && P.__onUser(); }

/* ---------- firestore ---------- */
export const getFirestore = () => ({});
export const collection = (db, name) => ({ kind: 'col', col: name });
export function doc(a, col, id) {
  if (a && a.kind === 'col') return { kind: 'doc', col: a.col, id: autoId() };
  return { kind: 'doc', col, id };
}
export const where = (f, op, v) => ({ t: 'where', f, op, v });
export const limit = (n) => ({ t: 'limit', n });
export const query = (col, ...cs) => ({ kind: 'query', col: col.col, cs });
export const serverTimestamp = () => ({ __ts: 1 });
export const increment = (n) => ({ __inc: n });

const snapOf = (col, id) => { const d = DB[col][id]; return { id, ref: { kind: 'doc', col, id }, exists: () => d !== undefined, data: () => clone(d) }; };
const run = (q) => {
  let ids = Object.keys(DB[q.col]).filter((id) => q.cs.filter((c) => c.t === 'where').every((c) => c.op === '==' && DB[q.col][id][c.f] === c.v));
  const l = q.cs.find((c) => c.t === 'limit'); if (l) ids = ids.slice(0, l.n);
  return ids;
};

/* ---------- 규칙 흉내: 읽기 ---------- */
const U = () => auth.currentUser;
const em = () => (U() ? U().email.toLowerCase() : '');
const isAdmin = () => !!U() && em() === TEACHER;
const school = () => !!U() && /@doksan\.hs\.kr$/.test(em());
function readOk(t) {
  const col = t.col, u = U();
  const whereEq = (f, v) => t.kind === 'query' && t.cs.some((c) => c.t === 'where' && c.f === f && c.op === '==' && c.v === v);
  const docD = t.kind === 'doc' ? DB[col][t.id] : undefined;
  let ok;
  if (col === 'config') ok = t.kind === 'doc' && t.id === 'admin' && isAdmin();
  else if (['site', 'quizzes', 'boards'].includes(col)) ok = true;
  else if (col === 'answers') ok = isAdmin() || (school() && t.kind === 'doc' && DB.subs[t.id + '_' + u.uid] !== undefined);
  else if (col === 'users') ok = isAdmin() || (school() && t.kind === 'doc' && t.id === u.uid);
  else if (col === 'questions') ok = isAdmin() || (t.kind === 'doc' ? (!docD || docD.public === true || (school() && docD.uid === u.uid)) : (whereEq('public', true) || (school() && whereEq('uid', u.uid))));
  else if (col === 'qpriv' || col === 'results') ok = isAdmin();
  else if (col === 'subs') ok = isAdmin() || (school() && t.kind === 'doc' && (!docD || docD.uid === u.uid));
  else ok = false;
  if (!ok) throw deny(col + ' 읽기 ' + (t.kind === 'doc' ? t.id : '(목록)'));
}
export async function getDoc(ref) { readOk(ref); P.__READS++; return snapOf(ref.col, ref.id); }
export async function getDocs(q) {
  if (q.kind === 'col') q = { kind: 'query', col: q.col, cs: [] };
  readOk(q); const ids = run(q); P.__READS += Math.max(1, ids.length);
  return { empty: !ids.length, docs: ids.map((id) => snapOf(q.col, id)) };
}
const listeners = [];
export function onSnapshot(target, cb, err) {
  try { readOk(target); } catch (e) { setTimeout(() => err && err(e), 0); return () => {}; }
  const L = { target, cb, seen: undefined };
  listeners.push(L); setTimeout(() => notify(L, true), 0);
  return () => { const i = listeners.indexOf(L); if (i >= 0) listeners.splice(i, 1); };
}
function notify(L, first) {
  const t = L.target, s = JSON.stringify(DB[t.col][t.id]);
  if (!first && s === L.seen) return;
  L.seen = s; P.__READS++; L.cb(snapOf(t.col, t.id));
}
P.__NOTIFY = P.__NOTIFY || []; P.__NOTIFY.push(() => listeners.slice().forEach((L) => notify(L, false)));

/* ---------- 쓰기 ---------- */
function resolve(v, T, old) {
  if (v && v.__ts) return T;
  if (v && v.__inc !== undefined) return (Number(old) || 0) + v.__inc;
  if (v instanceof Date) return v.getTime();
  if (Array.isArray(v)) return v.map((x) => resolve(x, T));
  if (v && typeof v === 'object') { const o = {}; for (const [k, x] of Object.entries(v)) o[k] = resolve(x, T, old && old[k]); return o; }
  return v;
}
function commit(ops) {
  const T = Date.now();
  const before = clone(DB), after = clone(DB);
  for (const o of ops) {
    const cur = after[o.ref.col][o.ref.id];
    if (o.op === 'delete') { delete after[o.ref.col][o.ref.id]; continue; }
    const data = resolve(o.data, T, o.merge ? cur : undefined);
    if (JSON.stringify(data).length > 1048000) { const e = new Error('Document exceeds the maximum allowed size of 1,048,576 bytes'); e.code = 'invalid-argument'; throw e; }
    after[o.ref.col][o.ref.id] = o.merge ? { ...(cur || {}), ...data } : data;
  }
  for (const o of ops) {
    const b = before[o.ref.col][o.ref.id], a = after[o.ref.col][o.ref.id];
    const kind = b === undefined ? 'create' : a === undefined ? 'delete' : 'update';
    const why = rule(kind, o.ref, b, a, T, before, after);
    if (why !== true) throw deny(kind + ' ' + o.ref.col + '/' + o.ref.id + ': ' + why);
  }
  for (const k of Object.keys(after)) DB[k] = after[k];
  (P.__NOTIFY || []).forEach((f) => f());
}
export async function setDoc(ref, data, opt) { commit([{ op: 'set', ref, data, merge: !!(opt && opt.merge) }]); }
export function writeBatch() {
  const ops = [];
  return { set: (ref, data, opt) => ops.push({ op: 'set', ref, data, merge: !!(opt && opt.merge) }), delete: (ref) => ops.push({ op: 'delete', ref }),
    commit: async () => commit(ops) };
}
export async function runTransaction(db, fn) {
  const ops = [];
  const tx = { get: async (ref) => { readOk(ref); return snapOf(ref.col, ref.id); }, set: (ref, data) => ops.push({ op: 'set', ref, data }),
    delete: (ref) => ops.push({ op: 'delete', ref }) };
  const r = await fn(tx); if (ops.length) commit(ops); return r;
}

/* ---------- 규칙 흉내: 쓰기 (firestore.rules 와 같게) ---------- */
const only = (o, keys) => Object.keys(o).every((k) => keys.includes(k));
const str = (v, max) => typeof v === 'string' && v.length <= max;
const filled = (v, max) => str(v, max) && v.length > 0;
function timeOk(a, b, f, gap, T) {
  const nv = a[f] ?? null, ov = (b || {})[f] ?? null;
  return nv === ov || (nv === T && (ov === null || T > ov + gap * 1000));
}
function rule(kind, ref, b, a, T, before, after) {
  const u = U(), me = u && u.uid, col = ref.col;
  if (['site', 'quizzes', 'answers', 'boards'].includes(col)) return isAdmin() || col + ' 쓰기 (선생님만)';
  if (col === 'config') return 'config 쓰기 금지';
  if (col === 'users') {
    if (kind === 'delete') return isAdmin() || 'users 지우기';
    return (school() && ref.id === me && only(a, ['sid', 'name', 'email', 'lastAsk', 'lastSubmit']) && a.email === em()
      && filled(a.sid, 20) && filled(a.name, 20) && timeOk(a, b, 'lastAsk', 20, T) && timeOk(a, b, 'lastSubmit', 10, T))
      || 'users ' + kind + ' (본인·형식·시간 간격)';
  }
  if (col === 'questions') {
    if (kind !== 'create') return isAdmin() || 'questions ' + kind + ' (선생님만)';
    return isAdmin() || (school() && only(a, ['boardId', 'uid', 'title', 'body', 'images', 'createdAt', 'answer', 'answerImages', 'answeredAt', 'public'])
      && a.uid === me && a.public === false && a.answer === '' && Array.isArray(a.answerImages) && a.answerImages.length === 0 && a.answeredAt === null
      && a.createdAt === T && str(a.title, 80) && str(a.body, 3000) && Array.isArray(a.images) && a.images.length <= 3
      && before.boards[a.boardId] !== undefined && (after.users[me] || {}).lastAsk === T) || 'questions create (형식·20초 간격)';
  }
  if (col === 'qpriv') {
    if (kind !== 'create') return isAdmin() || 'qpriv ' + kind;
    return isAdmin() || (school() && only(a, ['uid', 'sid', 'name', 'email']) && a.uid === me && a.email === em() && filled(a.sid, 20) && filled(a.name, 20)
      && before.questions[ref.id] === undefined && (after.questions[ref.id] || {}).uid === me) || 'qpriv create';
  }
  if (col === 'results') {
    if (kind !== 'create') return isAdmin() || 'results ' + kind;
    return isAdmin() || (school() && only(a, ['uid', 'email', 'sid', 'name', 'quizId', 'quizTitle', 'answers', 'total', 'time']) && a.uid === me && a.email === em()
      && a.time === T && filled(a.sid, 20) && filled(a.name, 20) && filled(a.quizId, 40) && str(a.quizTitle, 100)
      && Array.isArray(a.answers) && a.answers.length <= 200 && Number.isInteger(a.total) && (after.users[me] || {}).lastSubmit === T) || 'results create (형식·10초 간격)';
  }
  if (col === 'subs') {
    if (kind === 'delete') return isAdmin() || 'subs delete';
    return (school() && ref.id === a.quizId + '_' + me && only(a, ['uid', 'quizId', 'at']) && a.uid === me && a.at === T && (after.users[me] || {}).lastSubmit === T) || 'subs ' + kind;
  }
  return 'unknown ' + col;
}
