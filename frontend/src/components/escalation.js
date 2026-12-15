import { openModal, toast } from './ui.js';
import { store } from '../services/store.js';
import { getCurrentUser } from '../services/auth.js';

// Works without the AI service: pure manual escalation.
export async function openEscalation() {
  if (!getCurrentUser()) {
    toast('Please log in to log an escalation on the server. Still contact the duty doctor immediately.', 'err');
    return;
  }

  const r = await openModal({
    title: 'Emergency / manual escalation',
    body: `<p><strong>Do not wait for AI.</strong> Contact the duty doctor and the emergency desk directly using your hospital's emergency procedure.</p>
      <label for="esc-contact">Who was contacted?</label>
      <select id="esc-contact">
        <option value="" selected>Select contact</option>
        <option>Duty doctor</option>
        <option>Emergency desk</option>
        <option>Duty doctor and emergency desk</option>
      </select>`,
    actions: [{ label: 'Close', value: 'close' }, { label: 'Log escalation', value: 'log', kind: 'danger' }],
    collect: (el) => el.querySelector('#esc-contact').value,
  });

  if (r?.action === 'log') {
    try {
      await store.logEscalation({
        contacted: r.data || '',
        note: r.data || 'Escalation raised (no contact selected)',
      });
      toast('Manual escalation logged.');
    } catch (err) {
      toast(err.message || 'Could not log escalation.', 'err');
    }
  }
}
