import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword, signOut } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getFirestore, collection, addDoc, updateDoc, deleteDoc, doc, setDoc, getDoc, onSnapshot, query, orderBy, getDocs } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyCakEbU64_4sMhEA28_0ZVzLEuiB9s0G_o",
  authDomain: "unitrack-attendance-2d9a1.firebaseapp.com",
  projectId: "unitrack-attendance-2d9a1",
  storageBucket: "unitrack-attendance-2d9a1.firebasestorage.app",
  messagingSenderId: "800173182781",
  appId: "1:800173182781:web:0f0feaf9cf24c365c8ff54",
  measurementId: "G-XMCW6ZDM5D"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

const $ = (id) => document.getElementById(id);
const esc = (s = "") => String(s).replace(/[&<>"']/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));
const norm = (s = "") => String(s).trim().toLowerCase().replace(/\s+/g, " ");
const today = () => new Date().toISOString().slice(0, 10);

let loaderDone = false;
const loaderStart = Date.now();
function hideLoader() {
  if (loaderDone) return;
  const elapsed = Date.now() - loaderStart;
  const wait = Math.max(0, 750 - elapsed);
  setTimeout(() => {
    if (loaderDone) return;
    loaderDone = true;
    const loader = $("pageLoader");
    if (!loader) return;
    loader.classList.add("is-hidden");
    setTimeout(() => loader.remove(), 420);
  }, wait);
}

window.addEventListener("load", () => setTimeout(hideLoader, 350));
setTimeout(hideLoader, 1600);

let isRegister = false;
let currentUser = null;
let unsubSubs = null;
let unsubLogs = null;
let activeSub = null;
let editingSubId = null;
let pendingDeleteSub = null;
let subs = [];
const logUnsubs = new Map();
const logsMap = new Map();

function friendlyAuthMessage(err, registering) {
  const code = err?.code || "";
  if (code === "auth/email-already-in-use") {
    return "An account with this email already exists. Try logging in instead.";
  }
  if (code === "auth/invalid-email") {
    return "Please enter a valid email address.";
  }
  if (code === "auth/weak-password") {
    return "Choose a password with at least 6 characters.";
  }
  if (
    code === "auth/invalid-credential" ||
    code === "auth/wrong-password" ||
    code === "auth/user-not-found"
  ) {
    return registering
      ? "Could not create this account. Check your email and password."
      : "Email or password didn't match. Please try again.";
  }
  if (code === "auth/too-many-requests") {
    return "Too many attempts. Wait a moment and try again.";
  }
  if (code === "auth/network-request-failed") {
    return "Connection issue. Check your internet and try again.";
  }
  return registering
    ? "Couldn't create your account right now. Please try again."
    : "Couldn't sign you in right now. Please try again.";
}

document.documentElement.setAttribute("data-theme", localStorage.getItem("theme") || "dark");
if ($("medicalCountsPresent")) $("medicalCountsPresent").checked = localStorage.getItem("medAsPresent") !== "false";

$("themeToggle")?.addEventListener("click", () => {
  const next = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
  document.documentElement.setAttribute("data-theme", next);
  localStorage.setItem("theme", next);
});

$("togglePassword")?.addEventListener("click", () => {
  const inp = $("passwordInput");
  inp.type = inp.type === "password" ? "text" : "password";
});

$("medicalCountsPresent")?.addEventListener("change", () => {
  localStorage.setItem("medAsPresent", String($("medicalCountsPresent").checked));
  render();
});

$("tabLogin")?.addEventListener("click", () => {
  isRegister = false;
  $("tabLogin").classList.add("active");
  $("tabRegister")?.classList.remove("active");
  $("authSubmitBtn").textContent = "Login to UniTrack";
  $("authError").textContent = "";
});

$("tabRegister")?.addEventListener("click", () => {
  isRegister = true;
  $("tabRegister").classList.add("active");
  $("tabLogin")?.classList.remove("active");
  $("authSubmitBtn").textContent = "Create UniTrack Account";
  $("authError").textContent = "";
});

$("authForm")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  $("authError").textContent = "";
  $("authSubmitBtn").disabled = true;

  const email = $("emailInput").value.trim().toLowerCase();
  const pass = $("passwordInput").value;

  try {
    if (isRegister) {
      const cred = await createUserWithEmailAndPassword(auth, email, pass);
      const profileRef = doc(db, "users", cred.user.uid);
      const existing = await getDoc(profileRef);
      if (existing.exists()) {
        throw { code: "auth/email-already-in-use" };
      }
      await setDoc(profileRef, { email, createdAt: Date.now() });
    } else {
      await signInWithEmailAndPassword(auth, email, pass);
    }
    $("authForm").reset();
  } catch (err) {
    $("authError").textContent = friendlyAuthMessage(err, isRegister);
  } finally {
    $("authSubmitBtn").disabled = false;
  }
});

$("logoutBtn")?.addEventListener("click", () => $("logoutModal").classList.remove("hidden"));
$("cancelLogoutBtn")?.addEventListener("click", () => $("logoutModal").classList.add("hidden"));
$("confirmLogoutBtn")?.addEventListener("click", async () => {
  $("logoutModal").classList.add("hidden");
  await signOut(auth);
});

$("resetAccountBtn")?.addEventListener("click", () => $("resetAccountModal").classList.remove("hidden"));
$("cancelResetBtn")?.addEventListener("click", () => $("resetAccountModal").classList.add("hidden"));
$("confirmResetBtn")?.addEventListener("click", async () => {
  if (!currentUser) return;
  $("confirmResetBtn").disabled = true;
  try {
    const subSnap = await getDocs(collection(db, "users", currentUser.uid, "subjects"));
    for (const sDoc of subSnap.docs) {
      const logSnap = await getDocs(collection(db, "users", currentUser.uid, "subjects", sDoc.id, "logs"));
      await Promise.all(logSnap.docs.map((d) => deleteDoc(d.ref)));
      await deleteDoc(sDoc.ref);
    }
    logsMap.clear();
    subs = [];
    render();
    $("resetAccountModal").classList.add("hidden");
  } finally {
    $("confirmResetBtn").disabled = false;
  }
});

function openSubjectModal(sub = null) {
  editingSubId = sub ? sub.id : null;
  $("subjectError").textContent = "";
  $("subjectModalTitle").textContent = sub ? "Edit Subject" : "Add Subject";
  $("subjectSubmitBtn").textContent = sub ? "Update Subject" : "Save Subject";
  $("subCode").value = sub ? sub.code : "";
  $("subName").value = sub ? sub.name : "";
  $("subTarget").value = sub ? sub.target : 80;

  const baseTotal = sub ? Number(sub.baseTotal || 0) : 0;
  const basePresent = sub ? Number(sub.basePresent || 0) : 0;
  $("subBaseTotal").value = baseTotal;
  $("subBasePct").value = baseTotal > 0 ? Math.round((basePresent / baseTotal) * 1000) / 10 : "";
  $("subjectModal").classList.remove("hidden");
}

$("openAddModal")?.addEventListener("click", () => openSubjectModal(null));
$("closeModal")?.addEventListener("click", () => $("subjectModal").classList.add("hidden"));
$("cancelModal")?.addEventListener("click", () => $("subjectModal").classList.add("hidden"));
$("closeHistoryModal")?.addEventListener("click", () => {
  $("historyModal").classList.add("hidden");
  unsubLogs?.();
  unsubLogs = null;
  activeSub = null;
});

$("cancelDeleteBtn")?.addEventListener("click", () => {
  pendingDeleteSub = null;
  $("deleteModal").classList.add("hidden");
});

$("confirmDeleteBtn")?.addEventListener("click", async () => {
  if (!pendingDeleteSub || !currentUser) return;
  const sub = pendingDeleteSub;
  pendingDeleteSub = null;
  $("deleteModal").classList.add("hidden");
  const snap = await getDocs(collection(db, "users", currentUser.uid, "subjects", sub.id, "logs"));
  await Promise.all(snap.docs.map((d) => deleteDoc(d.ref)));
  await deleteDoc(doc(db, "users", currentUser.uid, "subjects", sub.id));
});

$("subjectForm")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!currentUser) return;
  $("subjectError").textContent = "";

  const code = $("subCode").value.trim();
  const name = $("subName").value.trim();
  const codeKey = norm(code);
  const nameKey = norm(name);

  const duplicate = subs.find((s) => {
    if (editingSubId && s.id === editingSubId) return false;
    return norm(s.code) === codeKey || norm(s.name) === nameKey;
  });

  if (duplicate) {
    $("subjectError").textContent = "This subject or code is already in your list.";
    return;
  }

  const baseTotal = Math.max(0, Math.floor(Number($("subBaseTotal").value) || 0));
  const rawPct = $("subBasePct").value;
  let basePresent = 0;

  if (baseTotal > 0 && rawPct !== "") {
    const pct = Math.min(100, Math.max(0, Number(rawPct) || 0));
    basePresent = Math.min(baseTotal, Math.max(0, Math.round((pct / 100) * baseTotal)));
  }

  const payload = {
    code,
    name,
    target: Math.min(100, Math.max(1, Number($("subTarget").value) || 80)),
    baseTotal,
    basePresent
  };

  if (editingSubId) {
    await updateDoc(doc(db, "users", currentUser.uid, "subjects", editingSubId), payload);
  } else {
    await addDoc(collection(db, "users", currentUser.uid, "subjects"), { ...payload, createdAt: Date.now() });
  }
  editingSubId = null;
  $("subjectForm").reset();
  $("subjectModal").classList.add("hidden");
});

const addLog = (subId, status, date = today(), note = "") =>
  currentUser && addDoc(collection(db, "users", currentUser.uid, "subjects", subId, "logs"), {
    status,
    date,
    note: note.trim(),
    createdAt: Date.now()
  });

const stats = (sub, logs) => {
  const med = $("medicalCountsPresent")?.checked ?? true;
  let present = Number(sub.basePresent || 0);
  let total = Number(sub.baseTotal || 0);
  for (const l of logs) {
    if (l.status === "present") { present++; total++; }
    else if (l.status === "absent") total++;
    else if (l.status === "medical" && med) { present++; total++; }
  }
  return { present, total };
};

const hint = (p, t, target) => {
  if (!t) return "No countable classes logged yet.";
  const r = target / 100;
  if ((p / t) * 100 >= target) {
    const b = Math.floor(p / r - t);
    return b > 0 ? `Safe: you can miss ${b} more class${b > 1 ? "es" : ""}.` : "Right on the edge.";
  }
  const n = Math.ceil((r * t - p) / (1 - r));
  return `Attend next ${n} class${n > 1 ? "es" : ""} to reach ${target}%.`;
};

function openHistory(sub) {
  activeSub = sub;
  $("historyTitle").textContent = `${sub.code} — History`;
  $("logDate").value = today();
  $("logStatus").value = "present";
  $("logNote").value = "";
  $("historyModal").classList.remove("hidden");
  unsubLogs?.();
  unsubLogs = onSnapshot(query(collection(db, "users", currentUser.uid, "subjects", sub.id, "logs"), orderBy("createdAt", "desc")), (snap) => {
    const logs = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    logsMap.set(sub.id, logs);
    $("historyList").innerHTML = logs.length
      ? logs.map((l) => `<div class="history-item"><div><span class="badge ${esc(l.status)}">${esc(l.status)}</span><strong>${esc(l.date)}</strong>${l.note ? ` — ${esc(l.note)}` : ""}</div><button class="btn btn-delete btn-sm" data-id="${esc(l.id)}">✕</button></div>`).join("")
      : `<p class="muted">No logs recorded yet.</p>`;
    $("historyList").querySelectorAll("[data-id]").forEach((btn) =>
      btn.addEventListener("click", () => deleteDoc(doc(db, "users", currentUser.uid, "subjects", sub.id, "logs", btn.dataset.id)))
    );
    render();
  });
}

$("logForm")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!activeSub) return;
  await addLog(activeSub.id, $("logStatus").value, $("logDate").value, $("logNote").value);
  $("logNote").value = "";
});

function render() {
  const grid = $("subjectsGrid");
  grid.innerHTML = "";
  $("emptyState").classList.toggle("hidden", subs.length > 0);
  $("totalSubjects").textContent = subs.length;
  let sp = 0, st = 0, lowCnt = 0;

  subs.forEach((sub) => {
    const logs = logsMap.get(sub.id) || [];
    const { present, total } = stats(sub, logs);
    sp += present; st += total;
    const pct = total ? Math.round((present / total) * 100) : 0;
    const low = total > 0 && pct < sub.target;
    if (low) lowCnt++;

    const card = document.createElement("div");
    card.className = "subject-card glass";
    card.innerHTML = `
      <div class="subject-top">
        <div>
          <div class="sub-code">${esc(sub.code)}</div>
          <div class="sub-name">${esc(sub.name)}</div>
        </div>
        <div class="pct-badge ${low ? "danger-text" : "success-text"}">${pct}%</div>
      </div>
      <div class="progress-track"><div class="progress-fill ${low ? "low" : ""}" style="width:${pct}%"></div></div>
      <div class="sub-meta"><span>Counted: ${present} / ${total}</span><span>Target: ${sub.target}%</span></div>
      <div class="sub-hint">${esc(hint(present, total, sub.target))}</div>
      <div class="attendance-actions">
        <button class="btn btn-present btn-sm" data-a="present">Present</button>
        <button class="btn btn-absent btn-sm" data-a="absent">Absent</button>
        <button class="btn btn-medical btn-sm" data-a="medical">Medical</button>
      </div>
      <div class="sub-secondary">
        <button class="btn btn-outline btn-sm" data-a="hist">History (${logs.length})</button>
        <div class="sub-secondary-right">
          <button class="btn btn-outline btn-sm" data-a="undo" ${logs.length ? "" : "disabled"}>Undo Last</button>
          <button class="btn btn-edit btn-sm" data-a="edit" title="Edit">✎</button>
          <button class="btn btn-delete btn-sm" data-a="del" title="Delete">🗑</button>
        </div>
      </div>`;

    card.querySelector('[data-a="present"]').onclick = () => addLog(sub.id, "present");
    card.querySelector('[data-a="absent"]').onclick = () => addLog(sub.id, "absent");
    card.querySelector('[data-a="medical"]').onclick = () => addLog(sub.id, "medical");
    card.querySelector('[data-a="edit"]').onclick = () => openSubjectModal(sub);
    card.querySelector('[data-a="hist"]').onclick = () => openHistory(sub);
    card.querySelector('[data-a="undo"]').onclick = async () => {
      const latest = logsMap.get(sub.id)?.[0];
      if (latest) await deleteDoc(doc(db, "users", currentUser.uid, "subjects", sub.id, "logs", latest.id));
    };
    card.querySelector('[data-a="del"]').onclick = () => {
      pendingDeleteSub = sub;
      $("deleteModalTitle").textContent = `Delete ${sub.code}?`;
      $("deleteModalText").textContent = `"${sub.name}" and all its attendance logs will be permanently deleted.`;
      $("deleteModal").classList.remove("hidden");
    };
    grid.appendChild(card);
  });

  $("overallPct").textContent = `${st ? Math.round((sp / st) * 100) : 0}%`;
  $("belowTarget").textContent = lowCnt;
}

function clearSubs() {
  unsubSubs?.(); unsubSubs = null;
  unsubLogs?.(); unsubLogs = null;
  for (const u of logUnsubs.values()) u();
  logUnsubs.clear();
  logsMap.clear();
  subs = [];
}

onAuthStateChanged(auth, (user) => {
  clearSubs();
  currentUser = user;
  if (!user) {
    $("authSection").classList.remove("hidden");
    $("appSection").classList.add("hidden");
    $("userArea").classList.add("hidden");
    hideLoader();
    return;
  }
  $("authSection").classList.add("hidden");
  $("appSection").classList.remove("hidden");
  $("userArea").classList.remove("hidden");
  $("userEmail").textContent = user.email;
  unsubSubs = onSnapshot(query(collection(db, "users", user.uid, "subjects"), orderBy("createdAt", "desc")), (snap) => {
    subs = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    const ids = new Set(subs.map((s) => s.id));
    for (const [id, u] of logUnsubs) if (!ids.has(id)) { u(); logUnsubs.delete(id); logsMap.delete(id); }
    for (const s of subs) if (!logUnsubs.has(s.id)) {
      logUnsubs.set(s.id, onSnapshot(query(collection(db, "users", user.uid, "subjects", s.id, "logs"), orderBy("createdAt", "desc")), (ls) => {
        logsMap.set(s.id, ls.docs.map((d) => ({ id: d.id, ...d.data() })));
        render();
      }));
    }
    render();
    hideLoader();
  }, () => hideLoader());
});
