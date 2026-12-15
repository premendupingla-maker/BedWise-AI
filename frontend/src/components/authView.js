import { signIn, signUp, requestPasswordReset } from '../services/auth.js';

const roles = ['Nurse', 'Doctor', 'Hospital Staff', 'Administrator'];

export function renderAuth(root, onSuccess, onClose) {
  let mode = 'login';

  const draw = (notice = '') => {
    const isSignup = mode === 'signup';
    const isReset = mode === 'reset';
    const title = isReset ? 'Reset your password' : isSignup ? 'Create your account' : 'Welcome back';
    const description = isReset
      ? 'Enter the Gmail address linked to your account.'
      : isSignup ? 'Set up your BedWise staff profile.' : 'Sign in to your hospital workspace.';

    root.innerHTML = `<main class="auth-page">
      <section class="auth-aside" aria-label="BedWise AI">
        <a class="auth-brand" href="#"><img src="/assets/logo.svg" alt="" width="42" height="42"><span><strong>BedWise AI</strong><small>Hospital bed management</small></span></a>
        <div class="auth-aside-copy"><span class="auth-kicker">CARE OPERATIONS</span><h1>Clarity for every bed. Confidence for every handoff.</h1><p>Sign in to manage admissions, bed availability, monitoring, and transfer recommendations.</p></div>
        <div class="auth-aside-foot"><span class="auth-status-dot"></span> Frontend demo environment</div>
      </section>
      <section class="auth-main">
        <div class="auth-form-wrap">
          <button type="button" class="auth-back" data-auth-close>Back to dashboard</button>
          <div class="auth-heading"><span class="auth-mobile-brand"><img src="/assets/logo.svg" alt="" width="36" height="36"><strong>BedWise AI</strong></span><p class="auth-eyebrow">STAFF ACCESS</p><h2>${title}</h2><p>${description}</p></div>
          ${notice ? `<p class="auth-notice" role="status">${notice}</p>` : ''}
          ${!isReset ? `<div class="auth-tabs" role="tablist" aria-label="Account access">
            <button type="button" class="auth-tab${!isSignup ? ' active' : ''}" data-mode="login" role="tab" aria-selected="${!isSignup}">Log in</button>
            <button type="button" class="auth-tab${isSignup ? ' active' : ''}" data-mode="signup" role="tab" aria-selected="${isSignup}">Sign up</button>
          </div>` : ''}
          <form id="auth-form" class="auth-form">
            ${isSignup ? `<label class="auth-field">Full name<input name="name" autocomplete="name" placeholder="Your name" required></label>
              <label class="auth-field">Username<input name="username" autocomplete="username" placeholder="Choose a username" required minlength="3"></label>
              <label class="auth-field">Gmail address<input name="email" type="email" autocomplete="email" placeholder="name@gmail.com" pattern="[A-Za-z0-9._%+-]+@gmail\\.com" title="Use a Gmail address" required></label>
              <label class="auth-field">Your role<select name="role" required>${roles.map((role) => `<option value="${role}">${role}</option>`).join('')}</select></label>` : ''}
            ${isReset ? `<label class="auth-field">Gmail address<input name="email" type="email" autocomplete="email" placeholder="name@gmail.com" required></label>` : ''}
            ${!isReset && !isSignup ? `<label class="auth-field">Username or Gmail<input name="identifier" autocomplete="username" placeholder="Username or name@gmail.com" required></label>` : ''}
            ${!isReset ? `<label class="auth-field">Password<input name="password" type="password" autocomplete="${isSignup ? 'new-password' : 'current-password'}" placeholder="${isSignup ? 'At least 8 characters' : 'Enter your password'}" minlength="8" required></label>` : ''}
            ${isSignup ? `<label class="auth-field">Confirm password<input name="confirmPassword" type="password" autocomplete="new-password" placeholder="Enter your password again" minlength="8" required></label>` : ''}
            <p class="auth-error" id="auth-error" role="alert" hidden></p>
            <button class="btn primary auth-submit" type="submit">${isReset ? 'Send reset link' : isSignup ? 'Create account' : 'Log in'}</button>
          </form>
          ${!isSignup && !isReset ? `<button type="button" class="auth-link" data-mode="reset">Forgot password?</button>` : ''}
          ${isReset ? `<button type="button" class="auth-link" data-mode="login">Back to log in</button>` : ''}
          <p class="auth-demo-note">Demo only: accounts are saved in this browser. Email delivery and secure server-issued JWTs are not connected.</p>
        </div>
      </section>
    </main>`;

    root.querySelectorAll('[data-mode]').forEach((button) => {
      button.addEventListener('click', () => { mode = button.dataset.mode; draw(); });
    });
    root.querySelector('[data-auth-close]').addEventListener('click', onClose);

    root.querySelector('#auth-form').addEventListener('submit', async (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      const data = Object.fromEntries(new FormData(form));
      const error = root.querySelector('#auth-error');
      const submit = form.querySelector('[type="submit"]');
      error.hidden = true;
      submit.disabled = true;
      try {
        if (isSignup) {
          if (data.password !== data.confirmPassword) throw new Error('Passwords do not match.');
          await signUp(data);
          onSuccess();
        } else if (isReset) {
          requestPasswordReset(data.email);
          draw('Reset request recorded in this demo. No email was sent.');
        } else {
          await signIn(data.identifier, data.password);
          onSuccess();
        }
      } catch (err) {
        error.textContent = err.message || 'Something went wrong. Please try again.';
        error.hidden = false;
        submit.disabled = false;
      }
    });
  };

  draw();
}