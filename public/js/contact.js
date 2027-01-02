import { get } from './api.js';

const { contact } = await get('config');
if (contact) {
  const a = document.getElementById('mail');
  a.textContent = contact;
  a.href = 'mailto:' + contact;
  document.getElementById('contact').hidden = false;
}
