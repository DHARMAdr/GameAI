/*
 * web/js/legal.js - the "Legal & Licenses" window (Terms, Privacy, Security, third-party credits, licence)
 * -----------------------------------------------------------------------------------------------------
 * WHY: you asked for standard legal and security documents that players can read inside the app.
 * HOW: the documents are plain text files in web/legal/ (copies of the .md files in the repo root).
 *      We fetch one when its tab is clicked and show it with textContent (never innerHTML, so a
 *      changed file can not inject code). A button is added to the title screen and to Settings.
 *      The first time the game runs, a small banner asks the player to accept the Terms and
 *      Privacy Policy; the answer is stored in localStorage ("cr_legal_ok").
 * IMPROVE: translate the texts, show the version/date, store acceptance per text version.
 */
const DOCS = [['Terms', 'TERMS.md'], ['Privacy', 'PRIVACY.md'], ['Security', 'SECURITY.md'], ['Credits', 'THIRD_PARTY_NOTICES.md'], ['Licence', 'LICENSE.txt']];
const el = (tag, css, text) => { const e = document.createElement(tag); if (css) e.style.cssText = css; if (text) e.textContent = text; return e; };
const store = { get: (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* private mode */ } } };

let box = null;
function open(first = 0) {
  if (box) return;
  box = el('div', 'position:fixed;inset:0;z-index:200;background:rgba(0,0,0,.7);display:flex;align-items:center;justify-content:center');
  const card = el('div', 'width:min(720px,94vw);height:min(560px,88vh);background:#0d1424;color:#e6eefc;border:1px solid #2a3a5c;border-radius:12px;display:flex;flex-direction:column;font:14px/1.5 system-ui,sans-serif');
  card.setAttribute('role', 'dialog'); card.setAttribute('aria-label', 'Legal and licenses');
  const tabs = el('div', 'display:flex;gap:6px;padding:10px 12px;border-bottom:1px solid #2a3a5c;flex-wrap:wrap');
  const body = el('pre', 'flex:1;margin:0;padding:14px 16px;overflow:auto;white-space:pre-wrap;word-break:break-word;font:13px/1.5 system-ui,sans-serif');
  const note = el('div', 'padding:6px 14px;font-size:12px;color:#8fa3c8', 'Generic standard text, not legal advice.');
  const close = el('button', 'margin-left:auto;padding:6px 12px', 'Close');
  const show = async (i) => {
    [...tabs.children].forEach((b, j) => { if (b !== close) b.style.opacity = j === i ? '1' : '0.6'; });
    body.textContent = 'Loading...';
    try { const r = await fetch('legal/' + DOCS[i][1]); body.textContent = r.ok ? await r.text() : 'Could not load this document.'; } catch (e) { body.textContent = 'Could not load this document (offline?).'; }
    body.scrollTop = 0;
  };
  DOCS.forEach(([name], i) => { const b = el('button', 'padding:6px 12px', name); b.onclick = () => show(i); tabs.appendChild(b); });
  tabs.appendChild(close);
  const shut = () => { box.remove(); box = null; removeEventListener('keydown', onKey, true); };
  const onKey = (e) => { if (e.code === 'Escape') { e.stopPropagation(); shut(); } };
  addEventListener('keydown', onKey, true); close.onclick = shut; box.onclick = (e) => { if (e.target === box) shut(); };
  card.append(tabs, body, note); box.appendChild(card); document.body.appendChild(box); show(first); close.focus();
}

export function initLegal() {
  /* buttons: title screen (after Settings) and the Settings panel */
  const t = document.getElementById('btn-settings');
  if (t && !document.getElementById('btn-legal')) { const b = el('button', '', 'Legal & Licenses'); b.id = 'btn-legal'; b.onclick = () => open(0); t.after(b); }
  const s = document.querySelector('#settings .row');
  if (s && !document.getElementById('set-legal')) { const b = el('button', '', 'Legal & Licenses'); b.id = 'set-legal'; b.onclick = () => open(0); s.prepend(b); }
  /* first-run acceptance banner */
  if (store.get('cr_legal_ok') !== '1') {
    const bar = el('div', 'position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:150;max-width:min(640px,92vw);background:#0d1424;color:#e6eefc;border:1px solid #2a3a5c;border-radius:10px;padding:10px 14px;font:13px/1.45 system-ui,sans-serif;display:flex;gap:10px;align-items:center;flex-wrap:wrap');
    bar.append(el('span', 'flex:1;min-width:220px', 'By playing you agree to the Terms of Use and Privacy Policy. The game keeps your data on your device.'));
    const r = el('button', 'padding:6px 12px', 'Read'), a = el('button', 'padding:6px 12px', 'Accept');
    r.onclick = () => open(0); a.onclick = () => { store.set('cr_legal_ok', '1'); bar.remove(); };
    bar.append(r, a); document.body.appendChild(bar);
  }
}
