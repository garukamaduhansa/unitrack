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
if (medicalCountsPresentEl) {
  medicalCountsPresentEl.checked = localStorage.getItem("medAsPresent") !== "false";
}

themeToggle?.addEventListener("click", () => {
  const next = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
  document.documentElement.setAttribute("data-theme", next);
  localStorage.setItem("theme", next);
});

togglePassword?.addEventListener("click", () => {
  const isPwd = passwordInput.type === "password";
  passwordInput.type = isPwd ? "text" : "password";
  togglePassword.textContent = isPwd ? "🙈" : "👁";
});

medicalCountsPresentEl?.addEventListener("change", () => {
  localStorage.setItem("medAsPresent", String(medicalCountsPresentEl.checked));
  renderSubjects();
});

tabLogin?.addEventListener("click", () => {
  isRegisterMode = false;
  tabLogin.classList.add("active");
  tabRegister?.classList.remove("active");
  authSubmitBtn.textContent = "Login to UniTrack";
  authError.textContent = "";
});

tabRegister?.addEventListener("click", () => {
  isRegisterMode = true;
  tabRegister.classList.add("active");
  tabLogin?.classList.remove("active");
  authSubmitBtn.textContent = "Create UniTrack Account";
  authError.textContent = "";
});

function formatAuthError(err) {
  const code = err?.code || "";
  if (code === "auth/api-key-not-valid") return "Invalid Firebase API key. Check firebaseConfig in app.js.";
  if (code === "auth/email-already-in-use") return "This email is already registered. Try Login.";
  if (code === "auth/invalid-credential" || code === "auth/wrong-password" || code === "auth/user-not-found") {
    return "Invalid email or password.";
  }
  if (code === "auth/weak-password") return "Password must be at least 6 characters.";
  return (err?.message || "Authentication failed.").replace("Firebase: ", "");
}

authForm?.addEventListener("submit", async (e) => {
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

logoutBtn?.addEventListener("click", () => signOut(auth));

openAddModal?.addEventListener("click", () => subjectModal.classList.remove("hidden"));
closeModal?.addEventListener("click", () => subjectModal.classList.add("hidden"));
cancelModal?.addEventListener("click", () => subjectModal.classList.add("hidden"));
closeHistoryModal?.addEventListener("click", () => {
  historyModal.classList.add("hidden");
  if (unsubscribeLogs) {
    unsubscribeLogs();
    unsubscribeLogs = null;
  }
  activeHistorySubject = null;
});

subjectForm?.addEventListener("submit", async (e) => {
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
  const medAsPresent = medicalCountsPresentEl?.checked ?? true;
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

  const needed = Math.ceil((ratio * total - present
