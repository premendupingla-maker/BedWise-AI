/**
 * BedWise AI — Centralized REST API Client & Shared UI Helpers
 * Vanilla ES6+ module attached to window.BedWiseAPI
 */
(function (global) {
  "use strict";

  const STORAGE_KEYS = {
    TOKEN: "bedwise_auth_token",
    USER: "bedwise_current_user",
  };

  const API_BASE_URL =
    global.BEDWISE_API_URL || "http://localhost:5000/api";

  function getToken() {
    return localStorage.getItem(STORAGE_KEYS.TOKEN);
  }

  function setToken(token) {
    if (token) {
      localStorage.setItem(STORAGE_KEYS.TOKEN, token);
    }
  }

  function getCurrentUser() {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.USER);
      return raw ? JSON.parse(raw) : null;
    } catch (_err) {
      return null;
    }
  }

  function setCurrentUser(user) {
    if (user) {
      localStorage.setItem(STORAGE_KEYS.USER, JSON.stringify(user));
    }
  }

  function clearAuth() {
    localStorage.removeItem(STORAGE_KEYS.TOKEN);
    localStorage.removeItem(STORAGE_KEYS.USER);
  }

  /**
   * Perform a JSON REST request against the Express backend.
   * Distinguishes network/backend-offline errors from API validation errors.
   */
  async function apiRequest(endpoint, options = {}) {
    const url = `${API_BASE_URL}${endpoint}`;
    const token = getToken();

    const headers = {
      "Content-Type": "application/json",
      ...(options.headers || {}),
    };

    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    try {
      const response = await fetch(url, {
        ...options,
        headers,
      });

      const contentType = response.headers.get("content-type") || "";
      const payload = contentType.includes("application/json")
        ? await response.json()
        : { message: await response.text() };

      if (!response.ok) {
        const error = new Error(
          payload.message || `Request failed with status ${response.status}`
        );
        error.status = response.status;
        error.payload = payload;
        throw error;
      }

      updateConnectionStatus(true);
      return payload;
    } catch (err) {
      if (err instanceof TypeError) {
        updateConnectionStatus(false);
        const offlineError = new Error(
          "Backend API is not connected yet. Start the Node.js/Express server to enable live data."
        );
        offlineError.isNetworkError = true;
        throw offlineError;
      }
      throw err;
    }
  }

  const endpoints = {
    auth: {
      register: (data) =>
        apiRequest("/auth/register", {
          method: "POST",
          body: JSON.stringify(data),
        }),
      login: (data) =>
        apiRequest("/auth/login", {
          method: "POST",
          body: JSON.stringify(data),
        }),
      profile: () => apiRequest("/auth/profile", { method: "GET" }),
      logout: () => apiRequest("/auth/logout", { method: "POST" }),
    },
    patients: {
      list: (query = "") =>
        apiRequest(`/patients${query ? `?${query}` : ""}`, { method: "GET" }),
      get: (id) => apiRequest(`/patients/${encodeURIComponent(id)}`),
      create: (data) =>
        apiRequest("/patients", {
          method: "POST",
          body: JSON.stringify(data),
        }),
      update: (id, data) =>
        apiRequest(`/patients/${encodeURIComponent(id)}`, {
          method: "PUT",
          body: JSON.stringify(data),
        }),
      remove: (id) =>
        apiRequest(`/patients/${encodeURIComponent(id)}`, {
          method: "DELETE",
        }),
    },
    beds: {
      list: (query = "") =>
        apiRequest(`/beds${query ? `?${query}` : ""}`, { method: "GET" }),
      available: () => apiRequest("/beds/available", { method: "GET" }),
      get: (id) => apiRequest(`/beds/${encodeURIComponent(id)}`),
      create: (data) =>
        apiRequest("/beds", {
          method: "POST",
          body: JSON.stringify(data),
        }),
      update: (id, data) =>
        apiRequest(`/beds/${encodeURIComponent(id)}`, {
          method: "PUT",
          body: JSON.stringify(data),
        }),
    },
    admissions: {
      list: (query = "") =>
        apiRequest(`/admissions${query ? `?${query}` : ""}`, { method: "GET" }),
      get: (id) => apiRequest(`/admissions/${encodeURIComponent(id)}`),
      create: (data) =>
        apiRequest("/admissions", {
          method: "POST",
          body: JSON.stringify(data),
        }),
      update: (id, data) =>
        apiRequest(`/admissions/${encodeURIComponent(id)}`, {
          method: "PUT",
          body: JSON.stringify(data),
        }),
      approve: (id, data) =>
        apiRequest(`/admissions/${encodeURIComponent(id)}/approve`, {
          method: "POST",
          body: JSON.stringify(data),
        }),
      discharge: (id, data = {}) =>
        apiRequest(`/admissions/${encodeURIComponent(id)}/discharge`, {
          method: "POST",
          body: JSON.stringify(data),
        }),
    },
    analytics: {
      overview: () => apiRequest("/analytics/overview", { method: "GET" }),
    },
  };

  function escapeHtml(value) {
    if (value === null || value === undefined) return "";
    return String(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatDateTime(value) {
    if (!value) return "--";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "--";
    return date.toLocaleString();
  }

  function updateConnectionStatus(isConnected) {
    const dot = document.getElementById("api-status-dot");
    const label = document.getElementById("api-status-text");
    if (!dot || !label) return;

    if (isConnected) {
      dot.classList.add("connected");
      label.textContent = "Backend Connected";
    } else {
      dot.classList.remove("connected");
      label.textContent = "Backend API Pending";
    }
  }

  function showToast(message, type = "info") {
    let container = document.getElementById("toast-container");
    if (!container) {
      container = document.createElement("div");
      container.id = "toast-container";
      container.className = "toast-container";
      container.setAttribute("aria-live", "polite");
      document.body.appendChild(container);
    }

    const toast = document.createElement("div");
    toast.className = `toast toast-${type}`;
    toast.textContent = message;
    container.appendChild(toast);

    setTimeout(() => {
      toast.remove();
    }, 4500);
  }

  function openModal(modalId) {
    const modal = document.getElementById(modalId);
    if (!modal) return;
    modal.classList.add("open");
    modal.setAttribute("aria-hidden", "false");
    const firstInput = modal.querySelector(
      "input:not([type=hidden]), select, textarea, button:not(.modal-close)"
    );
    if (firstInput) firstInput.focus();
  }

  function closeModal(modalId) {
    const modal = document.getElementById(modalId);
    if (!modal) return;
    modal.classList.remove("open");
    modal.setAttribute("aria-hidden", "true");
  }

  function initModalClosers() {
    document.querySelectorAll("[data-close-modal]").forEach((btn) => {
      btn.addEventListener("click", () => {
        closeModal(btn.getAttribute("data-close-modal"));
      });
    });

    document.querySelectorAll(".modal-backdrop").forEach((backdrop) => {
      backdrop.addEventListener("click", (event) => {
        if (event.target === backdrop) {
          closeModal(backdrop.id);
        }
      });
    });

    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        document.querySelectorAll(".modal-backdrop.open").forEach((modal) => {
          closeModal(modal.id);
        });
      }
    });
  }

  function initSidebarToggle() {
    const toggleBtn = document.getElementById("mobile-menu-btn");
    const sidebar = document.getElementById("app-sidebar");
    if (!toggleBtn || !sidebar) return;

    toggleBtn.addEventListener("click", () => {
      const isOpen = sidebar.classList.toggle("open");
      toggleBtn.setAttribute("aria-expanded", String(isOpen));
    });
  }

  global.BedWiseAPI = {
    API_BASE_URL,
    getToken,
    setToken,
    getCurrentUser,
    setCurrentUser,
    clearAuth,
    apiRequest,
    endpoints,
    escapeHtml,
    formatDateTime,
    updateConnectionStatus,
    showToast,
    openModal,
    closeModal,
    initModalClosers,
    initSidebarToggle,
  };
})(window);
