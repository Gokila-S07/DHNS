const KEYS = {
  admin: "dnhs_admin_token",
  user: "dnhs_user_token"
};

function setToken(role, token) {
  localStorage.setItem(KEYS[role], token || "");
}

function getToken(role) {
  return localStorage.getItem(KEYS[role]) || "";
}

function clearToken(role) {
  localStorage.removeItem(KEYS[role]);
}

function renderJson(id, value) {
  document.getElementById(id).textContent = JSON.stringify(value, null, 2);
}

async function login(role, email, password) {
  const res = await fetch("/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password })
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Login failed");

  if (data.user.role !== role) {
    throw new Error(`This page is for ${role} only`);
  }

  setToken(role, data.token);
  return data;
}

async function api(role, path, options = {}) {
  const token = getToken(role);
  const headers = options.headers || {};
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(path, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed: ${res.status}`);
  return data;
}

function requireRole(role) {
  if (!getToken(role)) {
    window.location.href = role === "admin" ? "/admin-login.html" : "/user-login.html";
  }
}

function logout(role) {
  clearToken(role);
  window.location.href = role === "admin" ? "/admin-login.html" : "/user-login.html";
}

window.DNHS = { login, api, requireRole, logout, getToken, renderJson };
