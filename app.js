const STORAGE_KEYS = {
  USERS: "skillbridge_users",
  CURRENT_USER: "skillbridge_current_user",
  CHATS: "skillbridge_chats",
  SESSION_LINKS: "skillbridge_session_meet_links",
  PRESENCE: "skillbridge_presence"
};
const LEGACY_CURRENT_USER_KEY = STORAGE_KEYS.CURRENT_USER;
const MEET_URL = "https://meet.google.com/new";
const ACTIVE_WINDOW_MS = 90 * 1000;
const FORCED_ACTIVE_MS = 30 * 60 * 1000;
const PRESENCE_HEARTBEAT_MS = 15 * 1000;
const SYNC_CHANNEL_NAME = "skillbridge_sync_v1";

const state = {
  selectedUserId: null,
  sessionUserId: null,
  chatPoller: null,
  presenceHeartbeat: null
};

function createTabId() {
  if (typeof window !== "undefined" && window.crypto && window.crypto.randomUUID) {
    return window.crypto.randomUUID();
  }
  return `tab_${Date.now()}_${Math.random().toString(16).slice(2, 10)}`;
}

const TAB_ID = createTabId();
let syncChannel = null;

const seedUsers = [
  {
    id: "u-demo",
    name: "Demo Mentor",
    email: "demo@skillbridge.dev",
    password: "demo123",
    skills: ["Web Dev", "UI Design", "Career Guidance"]
  },
  {
    id: "u-maya",
    name: "Maya Kapoor",
    email: "maya@skillbridge.dev",
    password: "mentor123",
    skills: ["Guitar", "Music Theory", "Songwriting"]
  },
  {
    id: "u-rohan",
    name: "Rohan Patel",
    email: "rohan@skillbridge.dev",
    password: "mentor123",
    skills: ["JavaScript", "Node.js", "API Design"]
  },
  {
    id: "u-zara",
    name: "Zara Khan",
    email: "zara@skillbridge.dev",
    password: "mentor123",
    skills: ["UI Design", "Figma", "Design Systems"]
  },
  {
    id: "u-dev",
    name: "Dev Malhotra",
    email: "dev@skillbridge.dev",
    password: "mentor123",
    skills: ["Public Speaking", "English Communication", "Debate"]
  }
];

const pages = {
  auth: document.getElementById("auth-page"),
  dashboard: document.getElementById("dashboard-page"),
  profile: document.getElementById("profile-page"),
  session: document.getElementById("session-page")
};

const nav = document.getElementById("main-nav");
const authMessage = document.getElementById("auth-message");
const loginForm = document.getElementById("login-form");
const signupForm = document.getElementById("signup-form");
const quickDemoLoginBtn = document.getElementById("quick-demo-login");
const resetDemoDataBtn = document.getElementById("reset-demo-data");
const showLoginBtn = document.getElementById("show-login");
const showSignupBtn = document.getElementById("show-signup");
const welcomeText = document.getElementById("welcome-text");
const presenceNote = document.getElementById("presence-note");
const dashboardStatus = document.getElementById("dashboard-status");
const userGrid = document.getElementById("user-grid");
const profileCard = document.getElementById("profile-card");
const sessionTitle = document.getElementById("session-title");
const chatMessages = document.getElementById("chat-messages");
const chatForm = document.getElementById("chat-form");
const chatInput = document.getElementById("chat-input");
const meetStatus = document.getElementById("meet-status");
const meetFallbackLink = document.getElementById("meet-fallback-link");
const activeMeetLink = document.getElementById("active-meet-link");
const meetLinkInput = document.getElementById("generated-meet-link");

function setMeetStatus(text = "", type = "") {
  if (!meetStatus) return;
  meetStatus.textContent = text;
  meetStatus.className = type ? `message ${type}` : "message";
}

function setDashboardStatus(text = "", type = "") {
  if (!dashboardStatus) return;
  dashboardStatus.textContent = text;
  dashboardStatus.className = type ? `message ${type}` : "message";
}

function parseJSON(value, fallback) {
  if (value === null || value === undefined || value === "") {
    return fallback;
  }
  try {
    const parsed = JSON.parse(value);
    return parsed === null || parsed === undefined ? fallback : parsed;
  } catch {
    return fallback;
  }
}

const memoryStorage = {};
const memorySessionStorage = {};

function storageGetItem(key) {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return Object.prototype.hasOwnProperty.call(memoryStorage, key) ? memoryStorage[key] : null;
  }
}

function storageSetItem(key, value) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    memoryStorage[key] = value;
  }
}

function storageRemoveItem(key) {
  try {
    window.localStorage.removeItem(key);
  } catch {
    delete memoryStorage[key];
  }
}

function sessionGetItem(key) {
  try {
    return window.sessionStorage.getItem(key);
  } catch {
    return Object.prototype.hasOwnProperty.call(memorySessionStorage, key)
      ? memorySessionStorage[key]
      : null;
  }
}

function sessionSetItem(key, value) {
  try {
    window.sessionStorage.setItem(key, value);
  } catch {
    memorySessionStorage[key] = value;
  }
}

function sessionRemoveItem(key) {
  try {
    window.sessionStorage.removeItem(key);
  } catch {
    delete memorySessionStorage[key];
  }
}

function postSync(eventType, payload) {
  if (!syncChannel) return;
  try {
    syncChannel.postMessage({
      from: TAB_ID,
      eventType,
      payload
    });
  } catch {
    // Ignore cross-tab sync errors and continue with local state.
  }
}

function getUsers() {
  const users = parseJSON(storageGetItem(STORAGE_KEYS.USERS), []);
  return Array.isArray(users) ? users : [];
}

function setUsers(users, shouldBroadcast = true) {
  storageSetItem(STORAGE_KEYS.USERS, JSON.stringify(users));
  if (shouldBroadcast) {
    postSync("users", users);
  }
}

function normalizeSkillList(skills) {
  if (!Array.isArray(skills)) return [];
  return skills.map((skill) => String(skill || "").trim()).filter(Boolean);
}

function normalizeUserRecord(user) {
  if (!user || typeof user !== "object") return null;

  const id = String(user.id || "").trim();
  const name = String(user.name || "").trim();
  const email = String(user.email || "")
    .trim()
    .toLowerCase();
  const password = String(user.password || "").trim();
  const skills = normalizeSkillList(user.skills);

  if (!id || !name || !email || !password || !skills.length) {
    return null;
  }

  return { id, name, email, password, skills };
}

function buildSeedUserMap() {
  const map = {};
  seedUsers.forEach((user) => {
    map[user.email.toLowerCase()] = { ...user, email: user.email.toLowerCase() };
  });
  return map;
}

function ensureUsersIntegrity() {
  const rawUsers = parseJSON(storageGetItem(STORAGE_KEYS.USERS), null);
  const parsedUsers = Array.isArray(rawUsers)
    ? rawUsers.map((user) => normalizeUserRecord(user)).filter(Boolean)
    : [];

  const userByEmail = {};
  parsedUsers.forEach((user) => {
    userByEmail[user.email] = user;
  });

  const seedByEmail = buildSeedUserMap();
  Object.keys(seedByEmail).forEach((email) => {
    if (!userByEmail[email]) {
      userByEmail[email] = seedByEmail[email];
    }
  });

  const finalUsers = Object.values(userByEmail);
  setUsers(finalUsers);
}

function getPresenceStore() {
  const store = parseJSON(storageGetItem(STORAGE_KEYS.PRESENCE), {});
  return store && typeof store === "object" && !Array.isArray(store) ? store : {};
}

function setPresenceStore(store, shouldBroadcast = true) {
  storageSetItem(STORAGE_KEYS.PRESENCE, JSON.stringify(store));
  if (shouldBroadcast) {
    postSync("presence", store);
  }
}

function markUserActive(userId) {
  if (!userId) return;
  const store = getPresenceStore();
  const current = store[userId] || {};
  store[userId] = {
    ...current,
    lastSeen: Date.now(),
    online: true
  };
  setPresenceStore(store);
}

function markUserOffline(userId) {
  if (!userId) return;
  const store = getPresenceStore();
  const current = store[userId] || {};
  const next = {
    ...current,
    lastSeen: Date.now(),
    online: false
  };
  delete next.forcedUntil;
  store[userId] = next;
  setPresenceStore(store);
}

function isUserActive(userId) {
  const presence = getPresenceStore()[userId];
  if (!presence) return false;

  const now = Date.now();
  const forcedUntil = Number(presence.forcedUntil || 0);
  if (forcedUntil > now) return true;

  if (!presence.online) return false;
  const lastSeen = Number(presence.lastSeen || 0);
  return now - lastSeen <= ACTIVE_WINDOW_MS;
}

function getActiveUsersCount(excludeUserId = null) {
  return getUsers().filter((user) => user.id !== excludeUserId && isUserActive(user.id)).length;
}

function renderPresenceNote(excludeUserId = null) {
  if (!presenceNote) return;
  const currentUser = getCurrentUser();
  if (!currentUser) {
    presenceNote.textContent = "";
    return;
  }
  const count = getActiveUsersCount(excludeUserId);
  presenceNote.textContent = `${count} active user${count === 1 ? "" : "s"} available now.`;
}

function activatePresentationUsers() {
  const currentUser = getCurrentUser();
  if (!currentUser) return 0;

  markUserActive(currentUser.id);
  const candidates = getUsers()
    .filter((user) => user.id !== currentUser.id)
    .slice(0, 2);
  const until = Date.now() + FORCED_ACTIVE_MS;
  const store = getPresenceStore();

  candidates.forEach((user) => {
    const current = store[user.id] || {};
    store[user.id] = {
      ...current,
      online: true,
      lastSeen: Date.now(),
      forcedUntil: until
    };
  });

  setPresenceStore(store);
  return candidates.length;
}

function stopPresenceHeartbeat() {
  if (state.presenceHeartbeat) {
    clearInterval(state.presenceHeartbeat);
    state.presenceHeartbeat = null;
  }
}

function startPresenceHeartbeat() {
  stopPresenceHeartbeat();
  const currentUser = getCurrentUser();
  if (!currentUser) return;

  markUserActive(currentUser.id);
  state.presenceHeartbeat = window.setInterval(() => {
    const signedInUser = getCurrentUser();
    if (!signedInUser) {
      stopPresenceHeartbeat();
      return;
    }

    markUserActive(signedInUser.id);
    if (pages.dashboard.classList.contains("active")) {
      renderDashboard();
    } else if (pages.profile.classList.contains("active") && state.selectedUserId) {
      renderProfile(state.selectedUserId);
    }
  }, PRESENCE_HEARTBEAT_MS);
}

function initializeUsers() {
  ensureUsersIntegrity();
}

function resetAppData() {
  stopPresenceHeartbeat();
  stopChatPolling();
  Object.values(STORAGE_KEYS).forEach((key) => storageRemoveItem(key));
  sessionRemoveItem(STORAGE_KEYS.CURRENT_USER);
  storageRemoveItem(LEGACY_CURRENT_USER_KEY);
  ensureUsersIntegrity();
  state.selectedUserId = null;
  state.sessionUserId = null;
  setCurrentUserId(null);
  setDashboardStatus("");
  setMeetStatus("");
  renderPresenceNote();
  renderMeetLinkState();
}

function migrateLegacyCurrentUser() {
  const sessionUser = sessionGetItem(STORAGE_KEYS.CURRENT_USER);
  if (sessionUser) return;

  const legacyUser = storageGetItem(LEGACY_CURRENT_USER_KEY);
  if (!legacyUser) return;

  sessionSetItem(STORAGE_KEYS.CURRENT_USER, legacyUser);
  storageRemoveItem(LEGACY_CURRENT_USER_KEY);
}

function refreshVisibleViews() {
  if (pages.dashboard.classList.contains("active")) {
    renderDashboard();
  }
  if (pages.profile.classList.contains("active") && state.selectedUserId) {
    renderProfile(state.selectedUserId);
  }
  if (pages.session.classList.contains("active")) {
    renderChatMessages();
    renderMeetLinkState();
  }
}

function initRealtimeSync() {
  if (typeof window === "undefined" || typeof window.BroadcastChannel === "undefined") {
    return;
  }

  syncChannel = new window.BroadcastChannel(SYNC_CHANNEL_NAME);
  syncChannel.addEventListener("message", (event) => {
    const data = event.data || {};
    if (!data || data.from === TAB_ID || !data.eventType) {
      return;
    }

    if (data.eventType === "users" && Array.isArray(data.payload)) {
      setUsers(data.payload, false);
      refreshVisibleViews();
      return;
    }

    if (
      data.eventType === "presence" &&
      data.payload &&
      typeof data.payload === "object" &&
      !Array.isArray(data.payload)
    ) {
      setPresenceStore(data.payload, false);
      refreshVisibleViews();
      return;
    }

    if (
      data.eventType === "chats" &&
      data.payload &&
      typeof data.payload === "object" &&
      !Array.isArray(data.payload)
    ) {
      setChatStore(data.payload, false);
      refreshVisibleViews();
      return;
    }

    if (
      data.eventType === "session_links" &&
      data.payload &&
      typeof data.payload === "object" &&
      !Array.isArray(data.payload)
    ) {
      setSessionLinkStore(data.payload, false);
      refreshVisibleViews();
    }
  });

  window.addEventListener(
    "beforeunload",
    () => {
      if (syncChannel) {
        syncChannel.close();
        syncChannel = null;
      }
    },
    { once: true }
  );
}

function getCurrentUserId() {
  return sessionGetItem(STORAGE_KEYS.CURRENT_USER);
}

function setCurrentUserId(id) {
  if (!id) {
    sessionRemoveItem(STORAGE_KEYS.CURRENT_USER);
    storageRemoveItem(LEGACY_CURRENT_USER_KEY);
    return;
  }
  sessionSetItem(STORAGE_KEYS.CURRENT_USER, id);
  // Clean up legacy shared-session key to avoid cross-tab overwrites.
  storageRemoveItem(LEGACY_CURRENT_USER_KEY);
}

function getCurrentUser() {
  const id = getCurrentUserId();
  if (!id) return null;
  return getUsers().find((user) => user.id === id) || null;
}

function findUserById(id) {
  return getUsers().find((user) => user.id === id) || null;
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function isValidPassword(password) {
  return password.trim().length >= 6;
}

function createUserId() {
  if (typeof window !== "undefined" && window.crypto && window.crypto.randomUUID) {
    return `u-${window.crypto.randomUUID()}`;
  }
  return `u-${Date.now()}_${Math.random().toString(16).slice(2, 8)}`;
}

function setAuthMessage(text, type = "error") {
  authMessage.textContent = text;
  authMessage.className = `message ${type}`;
}

function clearAuthMessage() {
  authMessage.textContent = "";
  authMessage.className = "message";
}

function showPage(pageName) {
  Object.entries(pages).forEach(([name, element]) => {
    element.classList.toggle("active", name === pageName);
  });

  if (pageName === "session") {
    startChatPolling();
  } else {
    stopChatPolling();
  }

  nav.classList.toggle("hidden", pageName === "auth");
}

function switchAuthTab(tab) {
  const loginActive = tab === "login";
  loginForm.classList.toggle("active", loginActive);
  signupForm.classList.toggle("active", !loginActive);
  showLoginBtn.classList.toggle("active", loginActive);
  showSignupBtn.classList.toggle("active", !loginActive);
  clearAuthMessage();
}

function renderUserCard(user) {
  const activeNow = isUserActive(user.id);
  const presenceClass = activeNow ? "is-active" : "is-offline";
  const presenceLabel = activeNow ? "Active now" : "Offline";
  const skillHTML = user.skills
    .map((skill) => `<span class="skill-pill">${skill}</span>`)
    .join("");

  return `
    <article class="card user-card">
      <div class="user-head">
        <div>
          <h3 class="card-title">${user.name}</h3>
          <p>${user.email}</p>
        </div>
        <span class="presence-badge ${presenceClass}">
          <span class="presence-dot"></span>${presenceLabel}
        </span>
      </div>
      <div class="skill-list">${skillHTML}</div>
      <button class="primary-btn" data-view-profile="${user.id}" type="button">View Profile</button>
    </article>
  `;
}

function renderDashboard() {
  const currentUser = getCurrentUser();
  if (!currentUser) {
    showPage("auth");
    return;
  }

  markUserActive(currentUser.id);
  const visibleUsers = getUsers().filter((user) => user.id !== currentUser.id);
  welcomeText.textContent = `Welcome ${currentUser.name}. Choose a person and start a skill exchange.`;
  renderPresenceNote(currentUser.id);

  if (!visibleUsers.length) {
    userGrid.innerHTML = `<div class="card user-card"><p>No users available yet.</p></div>`;
  } else {
    userGrid.innerHTML = visibleUsers.map((user) => renderUserCard(user)).join("");
  }

  showPage("dashboard");
}

function renderProfile(userId) {
  const currentUser = getCurrentUser();
  const profileUser = findUserById(userId);

  if (!currentUser || !profileUser) {
    renderDashboard();
    return;
  }

  state.selectedUserId = profileUser.id;
  const isMe = currentUser.id === profileUser.id;
  const activeNow = isUserActive(profileUser.id);
  const presenceClass = activeNow ? "is-active" : "is-offline";
  const presenceLabel = activeNow ? "Active now" : "Offline";
  const skillHTML = profileUser.skills
    .map((skill) => `<span class="skill-pill">${skill}</span>`)
    .join("");

  profileCard.innerHTML = `
    <div>
      <p class="eyebrow">Profile</p>
      <h2>${profileUser.name}</h2>
      <div class="profile-meta">
        <span>${profileUser.email}</span>
        <span>${profileUser.skills.length} skills listed</span>
        <span class="presence-badge ${presenceClass}">
          <span class="presence-dot"></span>${presenceLabel}
        </span>
      </div>
    </div>
    <div class="skill-list">${skillHTML}</div>
    ${
      isMe
        ? `<p>This is your profile. Explore Dashboard to connect with others.</p>`
        : `<div class="action-row">
            <button id="start-session" class="primary-btn" type="button">Start Session</button>
            <button id="open-chat" class="ghost-btn" type="button">Open Chat Only</button>
          </div>`
    }
  `;

  showPage("profile");
}

function getChatStore() {
  const store = parseJSON(storageGetItem(STORAGE_KEYS.CHATS), {});
  return store && typeof store === "object" && !Array.isArray(store) ? store : {};
}

function setChatStore(store, shouldBroadcast = true) {
  storageSetItem(STORAGE_KEYS.CHATS, JSON.stringify(store));
  if (shouldBroadcast) {
    postSync("chats", store);
  }
}

function chatKey(a, b) {
  return [a, b].sort().join("__");
}

function getMessages(a, b) {
  const store = getChatStore();
  return store[chatKey(a, b)] || [];
}

function addMessage(a, b, senderId, text) {
  const key = chatKey(a, b);
  const store = getChatStore();
  const next = [
    ...(store[key] || []),
    {
      id: `${Date.now()}_${Math.random().toString(16).slice(2)}`,
      senderId,
      text,
      createdAt: new Date().toISOString()
    }
  ];
  store[key] = next;
  setChatStore(store);
}

function getSessionLinkStore() {
  const store = parseJSON(storageGetItem(STORAGE_KEYS.SESSION_LINKS), {});
  return store && typeof store === "object" && !Array.isArray(store) ? store : {};
}

function setSessionLinkStore(store, shouldBroadcast = true) {
  storageSetItem(STORAGE_KEYS.SESSION_LINKS, JSON.stringify(store));
  if (shouldBroadcast) {
    postSync("session_links", store);
  }
}

function getSessionMeetLink(a, b) {
  const store = getSessionLinkStore();
  return store[chatKey(a, b)] || "";
}

function setSessionMeetLink(a, b, url) {
  const store = getSessionLinkStore();
  store[chatKey(a, b)] = url;
  setSessionLinkStore(store);
}

function isValidMeetLink(url) {
  if (!url) return false;
  return /^https:\/\/meet\.google\.com\/[a-z0-9-]+(?:\?.*)?$/i.test(url.trim());
}

function getCurrentSessionContext() {
  const currentUser = getCurrentUser();
  const sessionUser = findUserById(state.sessionUserId);
  if (!currentUser || !sessionUser) return null;
  return { currentUser, sessionUser };
}

function renderMeetLinkState() {
  if (!meetFallbackLink || !activeMeetLink || !meetLinkInput) {
    return;
  }

  const context = getCurrentSessionContext();
  if (!context) {
    activeMeetLink.classList.add("hidden");
    activeMeetLink.href = "#";
    meetFallbackLink.href = MEET_URL;
    meetFallbackLink.textContent = "Open Meet In New Tab";
    meetLinkInput.value = "";
    return;
  }

  const savedLink = getSessionMeetLink(context.currentUser.id, context.sessionUser.id);
  if (savedLink) {
    activeMeetLink.classList.remove("hidden");
    activeMeetLink.href = savedLink;
    activeMeetLink.textContent = `Current Session Meet Link: ${savedLink}`;
    meetLinkInput.value = savedLink;
    meetFallbackLink.href = savedLink;
    meetFallbackLink.textContent = "Open Saved Meet Link";
  } else {
    activeMeetLink.classList.add("hidden");
    activeMeetLink.href = "#";
    activeMeetLink.textContent = "Current Session Meet Link";
    meetLinkInput.value = "";
    meetFallbackLink.href = MEET_URL;
    meetFallbackLink.textContent = "Open Meet In New Tab";
  }
}

function launchMeetRoom() {
  const context = getCurrentSessionContext();
  const targetLink = context
    ? getSessionMeetLink(context.currentUser.id, context.sessionUser.id) || MEET_URL
    : MEET_URL;
  const popup = window.open(targetLink, "_blank");
  if (popup) {
    try {
      popup.opener = null;
    } catch {
      // Ignore opener assignment errors across browser policies.
    }
    if (targetLink === MEET_URL) {
      setMeetStatus(
        "Meet generator opened. Copy the final Meet URL from that tab and paste it here.",
        "success"
      );
    } else {
      setMeetStatus("Saved Meet room opened in a new tab.", "success");
    }
    return true;
  }
  setMeetStatus(
    "Popup blocked by browser. Use the text link below or allow popups for this site.",
    "error"
  );
  return false;
}

function formatTime(timestamp) {
  const date = new Date(timestamp);
  return date.toLocaleString([], {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit"
  });
}

function renderChatMessages() {
  const currentUser = getCurrentUser();
  const sessionUser = findUserById(state.sessionUserId);
  if (!currentUser || !sessionUser) return;

  const messages = getMessages(currentUser.id, sessionUser.id);
  if (!messages.length) {
    chatMessages.innerHTML = `<p class="chat-empty">No messages yet. Start the conversation.</p>`;
    return;
  }

  chatMessages.innerHTML = messages
    .map((message) => {
      const mine = message.senderId === currentUser.id;
      return `
        <div class="chat-item ${mine ? "mine" : "theirs"}">
          <div>${message.text}</div>
          <div class="chat-meta">${mine ? "You" : sessionUser.name} | ${formatTime(
            message.createdAt
          )}</div>
        </div>
      `;
    })
    .join("");

  chatMessages.scrollTop = chatMessages.scrollHeight;
}

function openSessionRoom(userId, openMeet = false) {
  const currentUser = getCurrentUser();
  const sessionUser = findUserById(userId);
  if (!currentUser || !sessionUser || currentUser.id === sessionUser.id) return;

  state.sessionUserId = sessionUser.id;
  if (sessionTitle) {
    sessionTitle.textContent = `Session with ${sessionUser.name}`;
  }
  setMeetStatus("");
  showPage("session");
  renderMeetLinkState();
  renderChatMessages();

  if (openMeet) {
    launchMeetRoom();
  } else {
    setMeetStatus(
      "Chat is ready. Open Meet and paste the generated room URL here to share exact access.",
      "success"
    );
  }
}

function startSession(userId) {
  openSessionRoom(userId, true);
}

function openChatOnly(userId) {
  openSessionRoom(userId, false);
}

function startChatPolling() {
  stopChatPolling();
  state.chatPoller = window.setInterval(() => {
    if (pages.session.classList.contains("active")) {
      renderChatMessages();
    }
  }, 1400);
}

function stopChatPolling() {
  if (state.chatPoller) {
    clearInterval(state.chatPoller);
    state.chatPoller = null;
  }
}

function bindAuthHandlers() {
  showLoginBtn.addEventListener("click", () => switchAuthTab("login"));
  showSignupBtn.addEventListener("click", () => switchAuthTab("signup"));

  if (quickDemoLoginBtn) {
    quickDemoLoginBtn.addEventListener("click", () => {
      ensureUsersIntegrity();
      const demoUser = getUsers().find((user) => user.email === "demo@skillbridge.dev");
      if (!demoUser) {
        setAuthMessage("Demo account unavailable. Click Reset Demo Data and try again.");
        return;
      }

      setCurrentUserId(demoUser.id);
      startPresenceHeartbeat();
      setAuthMessage("Logged in as demo user.", "success");
      setDashboardStatus("");
      renderDashboard();
    });
  }

  if (resetDemoDataBtn) {
    resetDemoDataBtn.addEventListener("click", () => {
      resetAppData();
      switchAuthTab("login");
      loginForm.reset();
      signupForm.reset();
      document.getElementById("login-email").value = "demo@skillbridge.dev";
      document.getElementById("login-password").value = "demo123";
      setAuthMessage("Demo data reset. Use prefilled credentials and click Login.", "success");
      showPage("auth");
    });
  }

  loginForm.addEventListener("submit", (event) => {
    event.preventDefault();

    const email = document.getElementById("login-email").value.trim().toLowerCase();
    const password = document.getElementById("login-password").value.trim();

    if (!isValidEmail(email)) {
      setAuthMessage("Please enter a valid email format.");
      return;
    }

    if (!isValidPassword(password)) {
      setAuthMessage("Password must be at least 6 characters.");
      return;
    }

    const user = getUsers().find((item) => item.email.toLowerCase() === email);
    if (!user || user.password !== password) {
      setAuthMessage(
        "Invalid credentials. Try demo@skillbridge.dev / demo123 or create a new account."
      );
      return;
    }

    setCurrentUserId(user.id);
    startPresenceHeartbeat();
    clearAuthMessage();
    loginForm.reset();
    setDashboardStatus("");
    renderDashboard();
  });

  signupForm.addEventListener("submit", (event) => {
    event.preventDefault();

    const name = document.getElementById("signup-name").value.trim();
    const email = document.getElementById("signup-email").value.trim().toLowerCase();
    const password = document.getElementById("signup-password").value.trim();
    const skillsInput = document.getElementById("signup-skills").value.trim();

    if (!name || name.length < 2) {
      setAuthMessage("Please enter your full name.");
      return;
    }

    if (!isValidEmail(email)) {
      setAuthMessage("Please enter a valid email format.");
      return;
    }

    if (!isValidPassword(password)) {
      setAuthMessage("Password must be at least 6 characters.");
      return;
    }

    const skills = skillsInput
      .split(",")
      .map((skill) => skill.trim())
      .filter(Boolean);
    if (!skills.length) {
      setAuthMessage("Please add at least one skill.");
      return;
    }

    const users = getUsers();
    const exists = users.some((item) => item.email.toLowerCase() === email);
    if (exists) {
      setAuthMessage("This email is already registered. Try logging in.");
      return;
    }

    const newUser = {
      id: createUserId(),
      name,
      email,
      password,
      skills
    };

    users.push(newUser);
    setUsers(users);
    setCurrentUserId(newUser.id);
    startPresenceHeartbeat();

    setAuthMessage("Account created successfully.", "success");
    signupForm.reset();
    setDashboardStatus("");
    renderDashboard();
  });
}

function bindNavigationHandlers() {
  document.getElementById("nav-dashboard").addEventListener("click", () => {
    renderDashboard();
  });

  document.getElementById("nav-my-profile").addEventListener("click", () => {
    const currentUser = getCurrentUser();
    if (currentUser) {
      renderProfile(currentUser.id);
    }
  });

  document.getElementById("nav-logout").addEventListener("click", () => {
    const currentUser = getCurrentUser();
    if (currentUser) {
      markUserOffline(currentUser.id);
    }

    stopPresenceHeartbeat();
    setCurrentUserId(null);
    state.selectedUserId = null;
    state.sessionUserId = null;
    stopChatPolling();
    setMeetStatus("");
    setDashboardStatus("");
    renderPresenceNote();
    renderMeetLinkState();
    switchAuthTab("login");
    showPage("auth");
  });

  document.getElementById("back-to-dashboard").addEventListener("click", renderDashboard);

  document.getElementById("back-to-profile").addEventListener("click", () => {
    if (state.sessionUserId) {
      renderProfile(state.sessionUserId);
    } else {
      renderDashboard();
    }
  });
}

function bindDirectoryHandlers() {
  userGrid.addEventListener("click", (event) => {
    const button = event.target.closest("[data-view-profile]");
    if (!button) return;
    const userId = button.getAttribute("data-view-profile");
    renderProfile(userId);
  });

  profileCard.addEventListener("click", (event) => {
    const startButton = event.target.closest("#start-session");
    const openChatButton = event.target.closest("#open-chat");
    if (!state.selectedUserId) return;

    if (startButton) {
      startSession(state.selectedUserId);
    }

    if (openChatButton) {
      openChatOnly(state.selectedUserId);
    }
  });

  const openMeetBtn = document.getElementById("open-meet");
  if (openMeetBtn) {
    openMeetBtn.addEventListener("click", () => {
      launchMeetRoom();
    });
  }

  const shareMeetBtn = document.getElementById("share-meet-link");
  if (shareMeetBtn) {
    shareMeetBtn.addEventListener("click", () => {
      const context = getCurrentSessionContext();
      if (!context) return;
      const savedLink = getSessionMeetLink(context.currentUser.id, context.sessionUser.id);
      const linkToShare = savedLink || MEET_URL;

      addMessage(
        context.currentUser.id,
        context.sessionUser.id,
        context.currentUser.id,
        `Join this Meet link: ${linkToShare}`
      );
      renderChatMessages();
      if (savedLink) {
        setMeetStatus("Saved Meet room link shared in chat.", "success");
      } else {
        setMeetStatus(
          "Generator link shared. Open Meet and paste final room URL to share the exact room.",
          "success"
        );
      }
    });
  }

  const saveMeetBtn = document.getElementById("save-meet-link");
  if (saveMeetBtn) {
    saveMeetBtn.addEventListener("click", () => {
      const context = getCurrentSessionContext();
      if (!context || !meetLinkInput) return;
      const enteredLink = meetLinkInput.value.trim();
      if (!isValidMeetLink(enteredLink)) {
        setMeetStatus(
          "Please paste a valid Meet URL like https://meet.google.com/abc-defg-hij",
          "error"
        );
        return;
      }

      setSessionMeetLink(context.currentUser.id, context.sessionUser.id, enteredLink);
      renderMeetLinkState();
      addMessage(
        context.currentUser.id,
        context.sessionUser.id,
        context.currentUser.id,
        `Confirmed Meet room link: ${enteredLink}`
      );
      renderChatMessages();
      setMeetStatus("Exact Meet room link saved and shared in chat.", "success");
    });
  }

  const copyMeetBtn = document.getElementById("copy-meet-link");
  if (copyMeetBtn) {
    copyMeetBtn.addEventListener("click", async () => {
      const context = getCurrentSessionContext();
      if (!context) return;
      const savedLink = getSessionMeetLink(context.currentUser.id, context.sessionUser.id);
      if (!savedLink) {
        setMeetStatus("No saved Meet link yet. Paste and save one first.", "error");
        return;
      }

      try {
        await navigator.clipboard.writeText(savedLink);
        setMeetStatus("Saved Meet link copied to clipboard.", "success");
      } catch {
        if (meetLinkInput) {
          meetLinkInput.focus();
          meetLinkInput.select();
        }
        setMeetStatus("Press Ctrl+C to copy the selected Meet link.", "success");
      }
    });
  }
}

function bindPresenceHandlers() {
  const activateDemoUsersBtn = document.getElementById("activate-demo-users");
  if (activateDemoUsersBtn) {
    activateDemoUsersBtn.addEventListener("click", () => {
      const activated = activatePresentationUsers();
      if (activated > 0) {
        setDashboardStatus(
          `Presentation mode enabled: ${activated} user${activated === 1 ? "" : "s"} set active for 30 minutes.`,
          "success"
        );
      } else {
        setDashboardStatus("Add more users to show active profiles.", "error");
      }
      renderDashboard();
    });
  }

  window.addEventListener("storage", (event) => {
    if (!event.key) return;

    if (event.key === STORAGE_KEYS.PRESENCE || event.key === STORAGE_KEYS.USERS) {
      if (pages.dashboard.classList.contains("active")) {
        renderDashboard();
      } else if (pages.profile.classList.contains("active") && state.selectedUserId) {
        renderProfile(state.selectedUserId);
      }
    }

    if (event.key === STORAGE_KEYS.CHATS && pages.session.classList.contains("active")) {
      renderChatMessages();
    }
  });

  window.addEventListener("beforeunload", () => {
    const currentUser = getCurrentUser();
    if (currentUser) {
      markUserOffline(currentUser.id);
    }
  });
}

function bindChatHandlers() {
  chatForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const currentUser = getCurrentUser();
    const text = chatInput.value.trim();
    if (!currentUser || !state.sessionUserId || !text) return;

    addMessage(currentUser.id, state.sessionUserId, currentUser.id, text);
    chatInput.value = "";
    renderChatMessages();
  });
}

function boot() {
  initializeUsers();
  migrateLegacyCurrentUser();
  initRealtimeSync();
  bindAuthHandlers();
  bindNavigationHandlers();
  bindDirectoryHandlers();
  bindPresenceHandlers();
  bindChatHandlers();
  renderMeetLinkState();

  const currentUser = getCurrentUser();
  if (currentUser) {
    startPresenceHeartbeat();
    renderDashboard();
  } else {
    stopPresenceHeartbeat();
    switchAuthTab("login");
    showPage("auth");
  }
}

try {
  boot();
} catch (error) {
  console.error("SkillBridge failed to initialize:", error);
  const appRoot = document.querySelector(".app-shell");
  if (appRoot) {
    const errorBanner = document.createElement("div");
    errorBanner.className = "card";
    errorBanner.style.padding = "0.85rem";
    errorBanner.style.marginBottom = "0.8rem";
    errorBanner.innerHTML =
      "<strong>App Error:</strong> Please refresh the page. If issue continues, clear browser cache.";
    appRoot.prepend(errorBanner);
  }
}
