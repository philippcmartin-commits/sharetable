/** What runs in the page. Forms and links do the work; this only keeps the window's connection, shows what is going on, and copies. */
export const SCRIPT = `'use strict';
const { page } = document.body.dataset;
function follow() {
  const lost = document.getElementById('lost');
  const status = document.getElementById('status');
  const live = new EventSource('live?on=' + encodeURIComponent(page));
  let failed = 0;
  live.onopen = () => { failed = 0; lost.hidden = true; };
  live.onerror = () => { if (page === 'last') { live.close(); return; } failed += 1; if (failed > 1 || live.readyState === 2) lost.hidden = false; };
  live.onmessage = ({ data }) => {
    const news = JSON.parse(data);
    if (news.say && status) status.textContent = news.say;
    if (news.go) location.replace(news.go);
  };
}
// The program ends once nobody follows any more.
if (page !== 'closed') follow();
addEventListener('pageshow', (event) => { if (event.persisted) location.reload(); });
for (const button of document.querySelectorAll('[data-copy]')) {
  button.addEventListener('click', async () => {
    const field = document.getElementById(button.dataset.copy);
    field.select();
    try { await navigator.clipboard.writeText(field.value); } catch { document.execCommand('copy'); }
    button.textContent = button.dataset.done;
  });
}
for (const form of document.forms) {
  form.addEventListener('submit', (event) => {
    if (form.dataset.sent) { event.preventDefault(); return; }
    form.dataset.sent = 'yes';
    for (const button of form.querySelectorAll('button')) button.setAttribute('aria-disabled', 'true');
  });
}
`;
