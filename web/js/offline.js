const DB_NAME = "DigitalTechOfflineDB";
const DB_VERSION = 1;
const STORE_KV = "kv";
const STORE_QUEUE = "sync_queue";

let _dbPromise = null;
let _flushPromise = null;

function openOfflineDb() {
  if (_dbPromise) return _dbPromise;
  _dbPromise = new Promise((resolve, reject) => {
    if (!("indexedDB" in window)) {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_KV)) db.createObjectStore(STORE_KV);
      if (!db.objectStoreNames.contains(STORE_QUEUE)) {
        db.createObjectStore(STORE_QUEUE, { keyPath: "qid", autoIncrement: true });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return _dbPromise;
}

export async function sha256Hex(text) {
  const s = String(text || "");
  if (window.crypto && window.crypto.subtle) {
    const buf = await window.crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
    return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
  }
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `fnv_${(h >>> 0).toString(16)}`;
}

export async function offlineCacheSet(key, value) {
  try {
    const db = await openOfflineDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_KV, "readwrite");
      tx.objectStore(STORE_KV).put({ value, updated_at: Date.now() }, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {}
}

export async function offlineCacheGet(key) {
  try {
    const db = await openOfflineDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_KV, "readonly");
      const req = tx.objectStore(STORE_KV).get(key);
      req.onsuccess = () => resolve(req.result ? req.result.value : null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function enqueueOfflineSync(item) {
  const db = await openOfflineDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_QUEUE, "readwrite");
    tx.objectStore(STORE_QUEUE).add({
      url: item.url,
      method: item.method || "POST",
      body: item.body || "{}",
      noAuth: Boolean(item.noAuth),
      label: item.label || "Offline action",
      created_at: new Date().toISOString(),
    });
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error);
  });
}

export async function listOfflineSyncQueue() {
  try {
    const db = await openOfflineDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_QUEUE, "readonly");
      const req = tx.objectStore(STORE_QUEUE).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}

async function removeQueueItem(qid) {
  const db = await openOfflineDb();
  return new Promise((resolve) => {
    const tx = db.transaction(STORE_QUEUE, "readwrite");
    tx.objectStore(STORE_QUEUE).delete(qid);
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}

export async function cacheAdminAuth(username, password) {
  const pwd_hash = await sha256Hex(password);
  await offlineCacheSet("offline_admin_auth", { username: String(username || "").trim(), pwd_hash });
}

export async function offlineAdminLogin(username, password) {
  const u = String(username || "").trim();
  const p = String(password || "").trim();
  const cached = await offlineCacheGet("offline_admin_auth");
  const givenHash = await sha256Hex(p);
  if (cached && cached.username === u && cached.pwd_hash === givenHash) {
    return { ok: true, token: `offline-admin-${Date.now()}`, role: "admin", username: u };
  }
  if (!cached && u === "admin" && p === "1234") {
    return { ok: true, token: `offline-admin-${Date.now()}`, role: "admin", username: u };
  }
  throw new Error(cached ? "Invalid offline admin username or password." : "Connect online once as Admin to enable offline Admin login.");
}

export async function cacheStudentAuth(student, rawPassword) {
  if (!student || !student.roll_no) return;
  const map = (await offlineCacheGet("offline_students_auth")) || {};
  const pwd_hash = rawPassword ? await sha256Hex(rawPassword) : (map[student.roll_no]?.pwd_hash || "");
  map[student.roll_no] = { student, pwd_hash };
  await offlineCacheSet("offline_students_auth", map);
}

export async function syncAdminStudentsToOfflineAuth(students) {
  if (!Array.isArray(students)) return;
  const map = (await offlineCacheGet("offline_students_auth")) || {};
  for (const s of students) {
    if (!s || !s.roll_no) continue;
    const pwd_hash = s.admin_password ? await sha256Hex(s.admin_password) : (map[s.roll_no]?.pwd_hash || "");
    map[s.roll_no] = { student: s, pwd_hash };
  }
  await offlineCacheSet("offline_students_auth", map);
}

export async function offlineStudentLogin(rollNo, password) {
  const roll = String(rollNo || "").trim();
  const pwd = String(password || "").trim();
  const map = (await offlineCacheGet("offline_students_auth")) || {};
  const rec = map[roll];
  if (!rec) {
    throw new Error("Offline login unavailable for this Roll No yet. Sign in online once or register offline.");
  }
  const givenHash = await sha256Hex(pwd);
  if (rec.pwd_hash && rec.pwd_hash !== givenHash) {
    throw new Error("Invalid Roll Number or Password.");
  }
  return { ok: true, token: `offline-stu-${Date.now()}`, role: "student", student: rec.student };
}

export async function offlineStudentRegister(payload) {
  const roll = String(payload.roll_no || "").trim();
  const pwd = String(payload.password || "").trim();
  if (!payload.student_name || !payload.father_name || !payload.mobile || !payload.course || !roll || pwd.length < 4) {
    throw new Error("Please fill all required fields (password min 4 characters).");
  }
  const map = (await offlineCacheGet("offline_students_auth")) || {};
  if (map[roll]) {
    throw new Error(`Roll Number '${roll}' is already registered offline.`);
  }
  const stu = {
    id: -Date.now(),
    student_name: String(payload.student_name).trim(),
    father_name: String(payload.father_name).trim(),
    mobile: String(payload.mobile).trim(),
    course: String(payload.course).trim(),
    batch: String(payload.batch || "").trim(),
    roll_no: roll,
    photo: String(payload.photo || "").trim(),
    has_password: true,
    admin_password: pwd,
  };
  await cacheStudentAuth(stu, pwd);
  const cachedList = (await offlineCacheGet("/api/students")) || [];
  await offlineCacheSet("/api/students", [stu, ...cachedList]);
  await offlineCacheSet("/api/student/profile", { student: stu, results: [], audit_logs: [] });
  await enqueueOfflineSync({
    url: "/api/student-register",
    method: "POST",
    body: JSON.stringify(payload),
    noAuth: true,
    label: `Register ${stu.student_name}`,
  });
  return { ok: true, token: `offline-stu-${Date.now()}`, role: "student", student: stu };
}

export async function offlineMutate(url, method, bodyStr) {
  if (url.startsWith("/api/ai/")) {
    throw new Error("AI Question Generator requires an internet connection.");
  }
  let data = {};
  try { data = bodyStr ? JSON.parse(bodyStr) : {}; } catch {}

  if (url === "/api/students" && method === "POST") {
    const stu = { id: -Date.now(), ...data, has_password: Boolean(data.password), admin_password: data.password || "" };
    const list = (await offlineCacheGet("/api/students")) || [];
    const next = [stu, ...list];
    await offlineCacheSet("/api/students", next);
    await offlineCacheSet("/api/students?compact=1", next.map(({ id, student_name, roll_no, course, batch }) => ({ id, student_name, roll_no, course, batch })));
    if (data.password) await cacheStudentAuth(stu, data.password);
    await enqueueOfflineSync({ url, method, body: bodyStr, label: "Add student" });
    return { ok: true, id: stu.id };
  }
  if (url.startsWith("/api/students/") && method === "PUT") {
    const id = Number(url.split("/").pop());
    const list = (await offlineCacheGet("/api/students")) || [];
    const next = list.map((s) => (Number(s.id) === id ? { ...s, ...data, admin_password: data.password || s.admin_password } : s));
    await offlineCacheSet("/api/students", next);
    await offlineCacheSet("/api/students?compact=1", next.map(({ id: sid, student_name, roll_no, course, batch }) => ({ id: sid, student_name, roll_no, course, batch })));
    await enqueueOfflineSync({ url, method, body: bodyStr, label: "Update student" });
    return { ok: true };
  }
  if (url.startsWith("/api/students/") && method === "DELETE") {
    const id = Number(url.split("/").pop());
    const list = (await offlineCacheGet("/api/students")) || [];
    const next = list.filter((s) => Number(s.id) !== id);
    await offlineCacheSet("/api/students", next);
    await offlineCacheSet("/api/students?compact=1", next.map(({ id: sid, student_name, roll_no, course, batch }) => ({ id: sid, student_name, roll_no, course, batch })));
    await enqueueOfflineSync({ url, method, body: bodyStr, label: "Delete student" });
    return { ok: true };
  }
  if (url.startsWith("/api/results/") && method === "DELETE") {
    const id = Number(url.split("/").pop());
    const list = (await offlineCacheGet("/api/results")) || [];
    await offlineCacheSet("/api/results", list.filter((r) => Number(r.id) !== id));
    await enqueueOfflineSync({ url, method, body: bodyStr, label: "Delete result" });
    return { ok: true };
  }
  if (url === "/api/courses" && method === "POST") {
    const res = (await offlineCacheGet("/api/courses")) || { courses: [] };
    if (!res.courses.includes(data.name)) res.courses.push(data.name);
    await offlineCacheSet("/api/courses", res);
    await enqueueOfflineSync({ url, method, body: bodyStr, label: "Add course" });
    return { ok: true, name: data.name };
  }
  if (url.startsWith("/api/courses") && method === "DELETE") {
    const name = new URL(url, window.location.origin).searchParams.get("name");
    const res = (await offlineCacheGet("/api/courses")) || { courses: [] };
    res.courses = res.courses.filter((c) => c !== name);
    await offlineCacheSet("/api/courses", res);
    await enqueueOfflineSync({ url, method, body: bodyStr, label: "Delete course" });
    return { ok: true };
  }
  if (url === "/api/subjects" && method === "POST") {
    const list = (await offlineCacheGet("/api/subjects")) || [];
    if (!list.some((s) => s.name === data.name)) list.push({ name: data.name, question_count: 0, total_marks: 0 });
    await offlineCacheSet("/api/subjects", list);
    await enqueueOfflineSync({ url, method, body: bodyStr, label: "Add subject" });
    return { ok: true, name: data.name };
  }
  if (url === "/api/questions" && method === "POST") {
    const q = { id: -Date.now(), ...data, marks: Number(data.marks || 1) };
    const list = (await offlineCacheGet("/api/questions?subject=ALL")) || [];
    await offlineCacheSet("/api/questions?subject=ALL", [q, ...list]);
    await enqueueOfflineSync({ url, method, body: bodyStr, label: "Add question" });
    return { ok: true, id: q.id };
  }
  if (url.startsWith("/api/questions/") && method === "DELETE") {
    const id = Number(url.split("/").pop());
    const list = (await offlineCacheGet("/api/questions?subject=ALL")) || [];
    await offlineCacheSet("/api/questions?subject=ALL", list.filter((q) => Number(q.id) !== id));
    await enqueueOfflineSync({ url, method, body: bodyStr, label: "Delete question" });
    return { ok: true };
  }
  if (url === "/api/settings" && method === "PUT") {
    const cur = (await offlineCacheGet("/api/settings")) || {};
    await offlineCacheSet("/api/settings", { ...cur, ...data });
    await enqueueOfflineSync({ url, method, body: bodyStr, label: "Save settings" });
    return { ok: true };
  }
  await enqueueOfflineSync({ url, method, body: bodyStr, label: "Offline change" });
  return { ok: true, offline: true };
}

async function tryReauthOfflineSession() {
  const token = sessionStorage.getItem("dt_token") || "";
  if (!token || !token.startsWith("offline-")) return token;
  const rawCreds = sessionStorage.getItem("dt_offline_reauth");
  if (!rawCreds) return "";
  try {
    const creds = JSON.parse(rawCreds);
    const endpoint = creds.role === "admin" ? "/api/login" : "/api/student-login";
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(creds.payload),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.token) {
      sessionStorage.setItem("dt_token", data.token);
      if (data.student) sessionStorage.setItem("dt_student", JSON.stringify(data.student));
      return data.token;
    }
  } catch {}
  return "";
}

export async function flushOfflineSyncQueue() {
  if (_flushPromise) return _flushPromise;
  _flushPromise = (async () => {
    if (!navigator.onLine) {
      const pending = await listOfflineSyncQueue();
      return { synced: 0, remaining: pending.length };
    }
    const items = await listOfflineSyncQueue();
    if (!items.length) return { synced: 0, remaining: 0 };

    let token = sessionStorage.getItem("dt_token") || "";
    if (token.startsWith("offline-")) {
      token = await tryReauthOfflineSession();
    }

    let synced = 0;
    for (const item of items) {
      if (!item.noAuth && (!token || token.startsWith("offline-"))) {
        continue;
      }
      try {
        const headers = { "Content-Type": "application/json" };
        if (!item.noAuth && token) headers["Authorization"] = `Bearer ${token}`;
        const res = await fetch(item.url, {
          method: item.method || "POST",
          headers,
          body: item.body,
        });
        if (res.ok || res.status === 409) {
          await removeQueueItem(item.qid);
          synced += 1;
        } else if (res.status === 401) {
          break;
        }
      } catch {
        break;
      }
    }
    const remaining = (await listOfflineSyncQueue()).length;
    return { synced, remaining, token };
  })();
  try {
    return await _flushPromise;
  } finally {
    _flushPromise = null;
  }
}

export async function warmOfflinePack(role, isBusyFn = null) {
  const token = sessionStorage.getItem("dt_token") || "";
  if (!navigator.onLine || !token || token.startsWith("offline-")) return;
  const fetchJson = async (url) => {
    if (typeof isBusyFn === "function" && isBusyFn()) return null;
    try {
      const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
      if (!res.ok) return null;
      const d = await res.json().catch(() => null);
      if (d !== null) await offlineCacheSet(url, d);
      return d;
    } catch {
      return null;
    }
  };
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));
  if (role === "admin") {
    const urls = [
      "/api/branding",
      "/api/dashboard",
      "/api/subjects",
      "/api/courses",
      "/api/students",
      "/api/questions?subject=ALL",
      "/api/results",
      "/api/settings",
      "/api/exam/questions?subject=ALL",
    ];
    for (const u of urls) {
      if (!navigator.onLine || (typeof isBusyFn === "function" && isBusyFn())) break;
      const d = await fetchJson(u);
      if (u === "/api/students" && Array.isArray(d)) {
        await offlineCacheSet("/api/students?compact=1", d.map(({ id, student_name, roll_no, course, batch }) => ({ id, student_name, roll_no, course, batch })));
        await syncAdminStudentsToOfflineAuth(d);
      }
      if (u === "/api/exam/questions?subject=ALL" && d) {
        await offlineCacheSet("/api/exam/questions?subject=ALL&issue=1", d);
      }
      await pause(280);
    }
  } else if (role === "student") {
    if (typeof isBusyFn === "function" && isBusyFn()) return;
    await fetchJson("/api/branding");
    await pause(200);
    const subjects = await fetchJson("/api/subjects");
    await pause(220);
    await fetchJson("/api/courses");
    await pause(220);
    await fetchJson("/api/student/profile");
    const list = Array.isArray(subjects?.subjects) ? subjects.subjects : (Array.isArray(subjects) ? subjects : []);
    const targets = ["ALL", ...list.slice(0, 10)];
    for (const subj of targets) {
      if (!navigator.onLine || (typeof isBusyFn === "function" && isBusyFn())) break;
      const name = typeof subj === "string" ? subj : subj?.name;
      if (!name) continue;
      const data = await fetchJson(`/api/exam/questions?subject=${encodeURIComponent(name)}`);
      if (data) await offlineCacheSet(`/api/exam/questions?subject=${encodeURIComponent(name)}&issue=1`, data);
      await pause(280);
    }
  }
}
