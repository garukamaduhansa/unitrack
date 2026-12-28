import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  getFirestore,
  collection,
  addDoc,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  orderBy,
  getDocs
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyCakEbU64_4sMhEA28_0ZVZLEuiB9s0G_o",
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

const themeToggle = document.getElementById("themeToggle");
const authSection = document.getElementById("authSection");
const appSection = document.getElementById("appSection");
const userArea = document.getElementById("userArea");
const userEmail = document.getElementById("userEmail");
const logoutBtn = document.getElementById("logoutBtn");
const tabLogin = document.getElementById("tabLogin");
const tabRegister = document.getElementById("tabRegister");
const authForm = document.getElementById("authForm");
const authSubmitBtn = document.getElementById("authSubmitBtn");
const authError = document.getElementById("authError");
const passwordInput = document.getElementById("passwordInput");
const togglePassword = document.getElementById("togglePassword");

const overallPctEl = document.getElementById("overallPct");
const totalSubjectsEl = document.getElementById("totalSubjects");
const belowTargetEl = document.getElementById("belowTarget");
const subjectsGrid = document.getElementById("subjectsGrid");
const emptyState = document.getElementById("emptyState");
const medicalCountsPresentEl = document.getElementById("medicalCountsPresent");

const subjectModal = document.getElementById("subjectModal");
const openAddModal = document.getElementById("openAddModal");
const closeModal = document.getElementById("closeModal");
const cancelModal = document.getElementById("cancelModal");
const subjectForm = document.getElementById("subjectForm");

const historyModal = document.getElementById("historyModal");
const historyTitle = document.getElementById("historyTitle");
const closeHistoryModal = document.getElementById("closeHistoryModal");
const logForm = document.getElementById("logForm");
const logDate = document.getElementById("logDate");
const logStatus = document.getElementById("logStatus");
const logNote = document.getElementById("logNote");
const historyList = document.getElementById("historyList");

let isRegisterMode = false;
let currentUser = null;
let unsubscribeSubjects = null;
let unsubscribeLogs = null;
const logListeners = new Map();
let activeHistorySubject = null;
let subjectsCache = [];
const logsBySubject = new Map();

const escapeHtml = (str = "") =>
  String(str).replace(/[&<>"']/g, (m) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[m]));

const todayStr = () => new Date().toISOString().slice(0, 10);

document.documentElement.setAttribute("data-theme", localStorage.getItem("theme") || "dark");
medicalCountsPresentEl.checked = localStorage.getItem("medAsPresent") !== "false";

themeToggle.addEventListener("click", () => {
  const next = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
  document.documentElement.setAttribute("data-theme", next);
  localStorage.setItem("theme", next);
});

togglePassword.addEventListener("click", () => {
  const isPwd = passwordInput.type === "password";
  passwordInput.type = isPwd ? "text" : "password";
  togglePassword.textContent = isPwd ? "🙈" : "👁";
});

medicalCountsPresentEl.addEventListener("change", () => {
  localStorage.setItem("medAsPresent", String(medicalCountsPresentEl.checked));
  renderSubjects();
});

tabLogin.addEventListener("click", () => {
  isRegisterMode = false;
  tabLogin.classList.add("active");
  tabRegister.classList.remove("active");
  authSubmitBtn.textContent = "Login to UniTrack";
  authError.textContent = "";
});

tabRegister.addEventListener("click", () => {
  isRegisterMode = true;
  tabRegister.classList.add("active");
  tabLogin.classList.remove("active");
  authSubmitBtn.textContent = "Create UniTrack Account";
  authError.textContent = "";
});

function formatAuthError(err) {
  const code = err?.code || "";
  if (code === "auth/api-key-not-valid") {
    return "Invalid Firebase API key. Check firebaseConfig in app.js.";
  }
  if (code === "auth/email-already-in-use") return "This email is already registered. Try Login.";
  if (code === "auth/invalid-credential" || code === "auth/wrong-password" || code === "auth/user-not-found") {
    return "Invalid email or password.";
  }
  if (code === "auth/weak-password") return "Password must be at least 6 characters.";
  return (err?.message || "Authentication failed.").replace("Firebase: ", "");
}

authForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  authError.textContent = "";
  authSubmitBtn.disabled = true;
  const email = document.getElementById("emailInput").value.trim();
  const password = passwordInput.value;

  try {
    if (isRegisterMode) {
      await createUserWithEmailAndPassword(auth, email, password);
    } else {
      await signInWithEmailAndPassword(auth, email, password);
    }
    authForm.reset();
  } catch (err) {
    authError.textContent = formatAuthError(err);
  } finally {
    authSubmitBtn.disabled = false;
  }
});

logoutBtn.addEventListener("click", () => signOut(auth));

openAddModal.addEventListener("click", () => subjectModal.classList.remove("hidden"));
closeModal.addEventListener("click", () => subjectModal.classList.add("hidden"));
cancelModal.addEventListener("click", () => subjectModal.classList.add("hidden"));
closeHistoryModal.addEventListener("click", () => {
  historyModal.classList.add("hidden");
  if (unsubscribeLogs) {
    unsubscribeLogs();
    unsubscribeLogs = null;
  }
  activeHistorySubject = null;
});

subjectForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!currentUser) return;
  const code = document.getElementById("subCode").value.trim();
  const name = document.getElementById("subName").value.trim();
  const target = Math.min(100, Math.max(1, Number(document.getElementById("subTarget").value) || 80));

  await addDoc(collection(db, "users", currentUser.uid, "subjects"), {
    code,
    name,
    target,
    createdAt: Date.now()
  });

  subjectForm.reset();
  document.getElementById("subTarget").value = "80";
  subjectModal.classList.add("hidden");
});

async function addAttendanceLog(subjectId, status, date = todayStr(), note = "") {
  if (!currentUser) return;
  await addDoc(collection(db, "users", currentUser.uid, "subjects", subjectId, "logs"), {
    status,
    date,
    note: note.trim(),
    createdAt: Date.now()
  });
}

function computeStats(logs) {
  const medAsPresent = medicalCountsPresentEl.checked;
  let present = 0;
  let total = 0;

  for (const log of logs) {
    if (log.status === "present") {
      present++;
      total++;
    } else if (log.status === "absent") {
      total++;
    } else if (log.status === "medical" && medAsPresent) {
      present++;
      total++;
    }
  }
  return { present, total };
}

function getStatusHint(present, total, target) {
  if (total === 0) return "No countable classes logged yet.";
  const ratio = target / 100;
  const currentPct = (present / total) * 100;

  if (currentPct >= target) {
    const safeBunks = Math.floor(present / ratio - total);
    return safeBunks > 0
      ? `Safe: you can miss ${safeBunks} more class${safeBunks > 1 ? "es" : ""}.`
      : "Right on the edge. Attend the next class.";
  }

  const needed = Math.ceil((ratio * total - present) / (1 - ratio));
  return `Attend next ${needed} class${needed > 1 ? "es" : ""} in a row to reach ${target}%.`;
}

function openHistory(sub) {
  activeHistorySubject = sub;
  historyTitle.textContent = `${sub.code} — History`;
  logDate.value = todayStr();
  logStatus.value = "present";
  logNote.value = "";
  historyModal.classList.remove("hidden");

  if (unsubscribeLogs) unsubscribeLogs();
  const q = query(
    collection(db, "users", currentUser.uid, "subjects", sub.id, "logs"),
    orderBy("createdAt", "desc")
  );
  unsubscribeLogs = onSnapshot(q, (snap) => {
    const logs = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    logsBySubject.set(sub.id, logs);
    renderHistoryList(sub.id, logs);
    renderSubjects();
  });
}

function renderHistoryList(subId, logs) {
  if (!logs.length) {
    historyList.innerHTML = `<p class="muted">No logs recorded yet.</p>`;
    return;
  }
  historyList.innerHTML = logs
    .map(
      (l) => `
      <div class="history-item">
        <div>
          <span class="badge ${escapeHtml(l.status)}">${escapeHtml(l.status)}</span>
          <strong>${escapeHtml(l.date)}</strong>
          ${l.note ? `<span class="muted"> — ${escapeHtml(l.note)}</span>` : ""}
        </div>
        <button class="btn btn-delete btn-sm" data-log-id="${escapeHtml(l.id)}">✕</button>
      </div>
    `
    )
    .join("");

  historyList.querySelectorAll("[data-log-id]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      await deleteDoc(
        doc(db, "users", currentUser.uid, "subjects", subId, "logs", btn.dataset.logId)
      );
    });
  });
}

logForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!activeHistorySubject) return;
  await addAttendanceLog(
    activeHistorySubject.id,
    logStatus.value,
    logDate.value,
    logNote.value
  );
  logNote.value = "";
});

function renderSubjects() {
  subjectsGrid.innerHTML = "";
  emptyState.classList.toggle("hidden", subjectsCache.length > 0);
  totalSubjectsEl.textContent = subjectsCache.length;

  let sumPresent = 0;
  let sumTotal = 0;
  let belowCount = 0;

  subjectsCache.forEach((sub) => {
    const logs = logsBySubject.get(sub.id) || [];
    const { present, total } = computeStats(logs);
    sumPresent += present;
    sumTotal += total;

    const pct = total > 0 ? Math.round((present / total) * 100) : 0;
    const isLow = total > 0 && pct < sub.target;
    if (isLow) belowCount++;

    const card = document.createElement("div");
    card.className = "subject-card glass";
    card.innerHTML = `
      <div class="subject-top">
        <div>
          <div class="sub-code">${escapeHtml(sub.code)}</div>
          <div class="sub-name">${escapeHtml(sub.name)}</div>
        </div>
        <div class="pct-badge ${isLow ? "danger-text" : "success-text"}">${pct}%</div>
      </div>
      <div class="progress-track">
        <div class="progress-fill ${isLow ? "low" : ""}" style="width: ${pct}%"></div>
      </div>
      <div class="sub-meta">
        <span>Counted: ${present} / ${total}</span>
        <span>Target: ${sub.target}%</span>
      </div>
      <div class="sub-hint">${escapeHtml(getStatusHint(present, total, sub.target))}</div>
      <div class="sub-actions-4">
        <button class="btn btn-present btn-sm" data-action="present">+ P</button>
        <button class="btn btn-absent btn-sm" data-action="absent">+ A</button>
        <button class="btn btn-medical btn-sm" data-action="medical">+ M</button>
        <button class="btn btn-delete btn-sm" data-action="delete" title="Delete">✕</button>
      </div>
      <div class="sub-secondary">
        <button class="btn btn-outline btn-sm" data-action="history">History (${logs.length})</button>
        <button class="btn btn-outline btn-sm" data-action="undo" ${logs.length ? "" : "disabled"}>Undo Last</button>
      </div>
    `;

    card.querySelector('[data-action="present"]').addEventListener("click", () =>
      addAttendanceLog(sub.id, "present")
    );
    card.querySelector('[data-action="absent"]').addEventListener("click", () =>
      addAttendanceLog(sub.id, "absent")
    );
    card.querySelector('[data-action="medical"]').addEventListener("click", () =>
      addAttendanceLog(sub.id, "medical")
    );
    card.querySelector('[data-action="history"]').addEventListener("click", () => openHistory(sub));
    card.querySelector('[data-action="undo"]').addEventListener("click", async () => {
      const latest = logsBySubject.get(sub.id)?.[0];
      if (!latest) return;
      await deleteDoc(doc(db, "users", currentUser.uid, "subjects", sub.id, "logs", latest.id));
    });
    card.querySelector('[data-action="delete"]').addEventListener("click", async () => {
      if (!confirm(`Delete ${sub.code} and all its logs?`)) return;
      const logSnap = await getDocs(collection(db, "users", currentUser.uid, "subjects", sub.id, "logs"));
      await Promise.all(logSnap.docs.map((d) => deleteDoc(d.ref)));
      await deleteDoc(doc(db, "users", currentUser.uid, "subjects", sub.id));
    });

    subjectsGrid.appendChild(card);
  });

  const overall = sumTotal > 0 ? Math.round((sumPresent / sumTotal) * 100) : 0;
  overallPctEl.textContent = `${overall}%`;
  belowTargetEl.textContent = belowCount;
}

function syncLogListeners(uid, subjects) {
  const activeIds = new Set(subjects.map((s) => s.id));

  for (const [id, unsub] of logListeners.entries()) {
    if (!activeIds.has(id)) {
      unsub();
      logListeners.delete(id);
      logsBySubject.delete(id);
    }
  }

  for (const sub of subjects) {
    if (logListeners.has(sub.id)) continue;
    const q = query(
      collection(db, "users", uid, "subjects", sub.id, "logs"),
      orderBy("createdAt", "desc")
    );
    const unsub = onSnapshot(q, (snap) => {
      logsBySubject.set(sub.id, snap.docs.map((d) => ({ id: d.id, ...d.data() })));
      renderSubjects();
    });
    logListeners.set(sub.id, unsub);
  }
}

function clearAllListeners() {
  if (unsubscribeSubjects) {
    unsubscribeSubjects();
    unsubscribeSubjects = null;
  }
  if (unsubscribeLogs) {
    unsubscribeLogs();
    unsubscribeLogs = null;
  }
  for (const unsub of logListeners.values()) unsub();
  logListeners.clear();
  logsBySubject.clear();
  subjectsCache = [];
}

onAuthStateChanged(auth, (user) => {
  clearAllListeners();
  currentUser = user;

  if (user) {
    authSection.classList.add("hidden");
    appSection.classList.remove("hidden");
    userArea.classList.remove("hidden");
    userEmail.textContent = user.email;

    const q = query(collection(db, "users", user.uid, "subjects"), orderBy("createdAt", "desc"));
    unsubscribeSubjects = onSnapshot(q, (snapshot) => {
      subjectsCache = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
      syncLogListeners(user.uid, subjectsCache);
      renderSubjects();
    });
  } else {
    authSection.classList.remove("hidden");
    appSection.classList.add("hidden");
    userArea.classList.add("hidden");
  }
});
```[cite: 6]

---

### Check කරන විදිහ
* `index.html`, `style.css`, `app.js` 3ම එකම folder එකේ Save කරලා **VS Code Live Server** එකෙන් open කරන්න (`index.html` double-click කරන්න එපා).
* Browser එකේ **Ctrl+Shift+R** ඔබලා **Sign Up** click කරලා account එකක් හදලා බලන්න.