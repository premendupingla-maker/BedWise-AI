/**
 * BedWise AI — Authentication, Form Validation & Role-Based Shell Controller
 */
(function (global) {
  "use strict";

  const API = global.BedWiseAPI;

  const ROLE_DEFAULT_ROUTES = {
    Admin: "dashboard.html",
    Doctor: "dashboard.html?view=clinical",
    Nurse: "dashboard.html?view=clinical",
    Receptionist: "patients.html",
  };

  function isValidEmail(email) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email).trim());
  }

  function setFieldError(inputId, errorId, message) {
    const input = document.getElementById(inputId);
    const errorEl = document.getElementById(errorId);
    if (input) {
      input.setAttribute("aria-invalid", message ? "true" : "false");
    }
    if (errorEl) {
      errorEl.textContent = message || "";
    }
  }

  function showAuthFeedback(message, type = "info") {
    const box = document.getElementById("auth-feedback");
    if (!box) return;
    box.className = `alert alert-${type}`;
    box.textContent = message;
    box.hidden = false;
  }

  function initPasswordToggles() {
    document.querySelectorAll("[data-toggle-password]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const targetId = btn.getAttribute("data-toggle-password");
        const input = document.getElementById(targetId);
        if (!input) return;
        const showing = input.type === "text";
        input.type = showing ? "password" : "text";
        btn.textContent = showing ? "Show" : "Hide";
        btn.setAttribute(
          "aria-label",
          showing ? "Show password" : "Hide password"
        );
      });
    });
  }

  function initLoginForm() {
    const form = document.getElementById("login-form");
    if (!form) return;

    const params = new URLSearchParams(global.location.search);
    const reason = params.get("reason");
    if (reason === "session_expired") {
      showAuthFeedback(
        "Your session expired or was signed out. Please sign in again.",
        "warning"
      );
    } else if (reason === "auth_required") {
      showAuthFeedback(
        "Please sign in with your hospital staff credentials to access the portal.",
        "info"
      );
    } else if (params.get("registered") === "1") {
      showAuthFeedback(
        "Staff account created. Sign in with your new credentials.",
        "success"
      );
    }

    form.addEventListener("submit", async (event) => {
      event.preventDefault();

      const email = document.getElementById("login-email").value.trim();
      const password = document.getElementById("login-password").value;
      let valid = true;

      if (!email || !isValidEmail(email)) {
        setFieldError(
          "login-email",
          "login-email-error",
          "Enter a valid hospital email address."
        );
        valid = false;
      } else {
        setFieldError("login-email", "login-email-error", "");
      }

      if (!password) {
        setFieldError(
          "login-password",
          "login-password-error",
          "Password is required."
        );
        valid = false;
      } else {
        setFieldError("login-password", "login-password-error", "");
      }

      if (!valid) return;

      const submitBtn = document.getElementById("login-submit-btn");
      submitBtn.disabled = true;
      submitBtn.textContent = "Signing in...";

      try {
        const result = await API.endpoints.auth.login({ email, password });
        if (result.token) API.setToken(result.token);
        if (result.user) API.setCurrentUser(result.user);

        const role = result.user?.role || "Admin";
        showAuthFeedback("Sign-in successful. Redirecting to your portal...", "success");
        global.location.href = ROLE_DEFAULT_ROUTES[role] || "dashboard.html";
      } catch (err) {
        showAuthFeedback(err.message, err.isNetworkError ? "warning" : "error");
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = "Sign In";
      }
    });
  }

  function initRegisterForm() {
    const form = document.getElementById("register-form");
    if (!form) return;

    form.addEventListener("submit", async (event) => {
      event.preventDefault();

      const fullName = document.getElementById("register-name").value.trim();
      const email = document.getElementById("register-email").value.trim();
      const role = document.getElementById("register-role").value;
      const password = document.getElementById("register-password").value;
      const confirmPassword = document.getElementById("register-confirm").value;

      let valid = true;

      if (fullName.length < 2) {
        setFieldError(
          "register-name",
          "register-name-error",
          "Enter your full name (at least 2 characters)."
        );
        valid = false;
      } else {
        setFieldError("register-name", "register-name-error", "");
      }

      if (!isValidEmail(email)) {
        setFieldError(
          "register-email",
          "register-email-error",
          "Enter a valid work email address."
        );
        valid = false;
      } else {
        setFieldError("register-email", "register-email-error", "");
      }

      if (!role) {
        setFieldError(
          "register-role",
          "register-role-error",
          "Select your assigned hospital role."
        );
        valid = false;
      } else {
        setFieldError("register-role", "register-role-error", "");
      }

      const strongEnough =
        password.length >= 8 && /[A-Za-z]/.test(password) && /\d/.test(password);
      if (!strongEnough) {
        setFieldError(
          "register-password",
          "register-password-error",
          "Password must be at least 8 characters and include letters and numbers."
        );
        valid = false;
      } else {
        setFieldError("register-password", "register-password-error", "");
      }

      if (password !== confirmPassword) {
        setFieldError(
          "register-confirm",
          "register-confirm-error",
          "Passwords do not match."
        );
        valid = false;
      } else {
        setFieldError("register-confirm", "register-confirm-error", "");
      }

      if (!valid) return;

      const submitBtn = document.getElementById("register-submit-btn");
      submitBtn.disabled = true;
      submitBtn.textContent = "Creating account...";

      try {
        await API.endpoints.auth.register({
          fullName,
          email,
          role,
          password,
        });
        showAuthFeedback(
          "Account created successfully. You can now sign in.",
          "success"
        );
        form.reset();
      } catch (err) {
        showAuthFeedback(err.message, err.isNetworkError ? "warning" : "error");
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = "Create Account";
      }
    });
  }

  async function verifySessionAndHydrateShell() {
    const userNameEl = document.getElementById("sidebar-user-name");
    const userRoleEl = document.getElementById("sidebar-user-role");
    const logoutBtn = document.getElementById("logout-btn");

    if (!userNameEl || !userRoleEl) return;

    const token = API.getToken();
    const cachedUser = API.getCurrentUser();

    if (cachedUser) {
      userNameEl.textContent =
        cachedUser.fullName || cachedUser.email || "Staff Member";
      userRoleEl.textContent = cachedUser.role || "Hospital Staff";
    } else {
      userNameEl.textContent = "Frontend UI Preview";
      userRoleEl.textContent = "Sign in once backend is active";
    }

    if (token) {
      try {
        const profileRes = await API.endpoints.auth.profile();
        if (profileRes.user) {
          API.setCurrentUser(profileRes.user);
          userNameEl.textContent =
            profileRes.user.fullName || profileRes.user.email || "Staff Member";
          userRoleEl.textContent = profileRes.user.role || "Hospital Staff";
        }
      } catch (err) {
        if (!err.isNetworkError && (err.status === 401 || err.status === 403)) {
          API.clearAuth();
          global.location.href = "login.html?reason=session_expired";
          return;
        }
      }
    } else {
      try {
        await API.apiRequest("/health", { method: "GET" });
        global.location.href = "login.html?reason=auth_required";
        return;
      } catch (_err) {
        // Backend is offline; keep UI preview mode active.
      }
    }

    if (logoutBtn) {
      logoutBtn.addEventListener("click", async () => {
        try {
          if (API.getToken()) {
            await API.endpoints.auth.logout();
          }
        } catch (_err) {
          // Proceed with local sign-out even if server is offline
        } finally {
          API.clearAuth();
          global.location.href = "login.html";
        }
      });
    }
  }

  document.addEventListener("DOMContentLoaded", () => {
    initPasswordToggles();
    initLoginForm();
    initRegisterForm();
    verifySessionAndHydrateShell();
    if (API) {
      API.initModalClosers();
      API.initSidebarToggle();
    }
  });
})(window);
