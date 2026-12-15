import { renderRegForm, bindRegForm } from '../components/regForm.js';
import { getCurrentUser } from '../services/auth.js';
import { authRequiredBanner } from '../components/ui.js';

export default {
  title: 'Emergency Registration',
  static: true, // the form is never re-rendered while staff type
  render: () => `<div class="page-h"><div><h1>Emergency Patient Registration</h1><p>Essential information first. Everything else can be added later.</p></div></div>
    ${!getCurrentUser() ? authRequiredBanner() : ''}
    <div class="cols wide-left"><div class="card">${renderRegForm()}</div>
    <div class="card"><h2>Safety notes</h2><ul class="plain"><li>Emergency care never waits for AI or for this form.</li><li>Leave unknown fields empty. They show as "Not Provided" and are never guessed.</li>
    <li>Patient registration saves directly to MongoDB and triggers advisory AI review in the background without blocking registration.</li><li>This is an educational prototype, not a clinically validated system.</li></ul></div></div>`,
  mount: (el) => bindRegForm(el.querySelector('.reg-form')),
};
