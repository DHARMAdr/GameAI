/*
 * web/js/radial.js - the round spell wheel (hold the MIDDLE mouse button, or press G)
 * ----------------------------------------------------------------------------------------
 * WHY: the player asked for a "PUBG-style" wheel: press a button, a circle of spells pops up like a
 *      clock, you move the mouse toward the one you want, and let go to pick it. It is faster than
 *      reaching for the number keys and works nicely with a mouse.
 * HOW:
 *   - open(): shows the wheel and gives the mouse to the wheel. While it is open the camera does NOT
 *     turn: we take the mouse movement (input.dx / input.dy) for ourselves and move a little
 *     "virtual cursor" inside the circle (the real cursor is locked by the game).
 *   - The slice the cursor points at is chosen from its ANGLE (like the hands of a clock: slice 0 is
 *     at 12 o'clock, then clockwise). A short push is enough, so you never need to move far.
 *   - Middle mouse: open on press, cast on release. G: press once to open, press again (or click)
 *     to cast, Esc to cancel. Both ways show the same wheel.
 *   - Each slice shows the icon, the name and the number of charges left. Empty slices are dimmed.
 *   - Everything is plain HTML + one <canvas>-free SVG-less layout (absolute positioned divs), so it
 *     costs almost nothing and works on any GPU.
 * IMPROVE: add a "favourites" ring, controller stick support, a slow-motion effect while open,
 *      and a second ring for character abilities.
 */
import { SPELLS } from './spells.js';
import { ELEMENTS } from '../shared/constants.js';

export class Radial {
  constructor(game) {
    this.g = game; this.isOpen = false; this.sel = -1; this.cx = 0; this.cy = 0; this.how = null;
    this.build();
    /* middle mouse button: press = open, release = cast. We listen on window so it also works while
       the pointer is locked to the canvas. */
    addEventListener('mousedown', (e) => { if (e.button === 1 && this.canUse()) { e.preventDefault(); this.open('mid'); } });
    addEventListener('mouseup', (e) => { if (e.button === 1 && this.isOpen && this.how === 'mid') { e.preventDefault(); this.close(true); } });
    addEventListener('auxclick', (e) => { if (e.button === 1) e.preventDefault(); });
    /* in "G mode" a left click also confirms */
    addEventListener('mousedown', (e) => { if (e.button === 0 && this.isOpen && this.how === 'key') { e.preventDefault(); e.stopPropagation(); this.close(true); } }, true);
  }

  canUse() { const g = this.g; return g.mode === 'playing' && g.w && !g.cave && !g.craft; }

  build() {
    if (!document.getElementById('radial-css')) {
      const st = document.createElement('style'); st.id = 'radial-css';
      st.textContent = `#radial{position:fixed;left:50%;top:50%;width:360px;height:360px;margin:-180px 0 0 -180px;z-index:30;pointer-events:none;display:none}
      #radial .ring{position:absolute;inset:0;border-radius:50%;background:radial-gradient(circle,rgba(8,10,20,.15) 0,rgba(8,10,20,.78) 38%,rgba(8,10,20,.88) 100%);border:2px solid rgba(180,190,255,.35);box-shadow:0 0 40px rgba(0,0,0,.6)}
      #radial .hub{position:absolute;left:50%;top:50%;width:92px;height:92px;margin:-46px 0 0 -46px;border-radius:50%;background:rgba(10,12,24,.9);border:2px solid rgba(255,255,255,.25);display:flex;flex-direction:column;align-items:center;justify-content:center;color:#fff;font:600 13px system-ui,sans-serif;text-align:center}
      #radial .hub b{font-size:26px;line-height:1}
      #radial .sl{position:absolute;width:74px;height:74px;margin:-37px 0 0 -37px;border-radius:50%;background:rgba(25,28,46,.85);border:2px solid #556;color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;font:600 11px system-ui,sans-serif;transition:transform .08s,background .08s}
      #radial .sl b{font-size:26px;line-height:1.1}
      #radial .sl em{font-style:normal;opacity:.9}
      #radial .sl.on{transform:scale(1.22);background:rgba(50,56,92,.96);box-shadow:0 0 22px var(--c)}
      #radial .sl.no{opacity:.4}
      #radial .dot{position:absolute;width:10px;height:10px;margin:-5px 0 0 -5px;border-radius:50%;background:#fff;box-shadow:0 0 8px #fff}
      #radial .hint{position:absolute;left:0;right:0;top:-30px;text-align:center;color:#cde;font:12px system-ui,sans-serif;text-shadow:0 1px 3px #000}`;
      document.head.appendChild(st);
    }
    const el = document.createElement('div'); el.id = 'radial'; this.el = el;
    const R = 134, n = SPELLS.length;
    el.innerHTML = '<div class="ring"></div>' + SPELLS.map((s, i) => {
      const a = (i / n) * Math.PI * 2 - Math.PI / 2;      // slice 0 at 12 o'clock, then clockwise
      return `<div class="sl" data-i="${i}" style="left:${180 + Math.cos(a) * R}px;top:${180 + Math.sin(a) * R}px;--c:${s.color};border-color:${ELEMENTS[s.el].css}"><b>${s.icon}</b><em>${s.name}</em><em class="n"></em></div>`;
    }).join('') + '<div class="hub"><b></b><span></span></div><div class="dot"></div><div class="hint">Move the mouse to pick · release to cast</div>';
    document.body.appendChild(el);
    this.slices = [...el.querySelectorAll('.sl')]; this.hubIcon = el.querySelector('.hub b'); this.hubName = el.querySelector('.hub span'); this.dot = el.querySelector('.dot');
  }

  open(how) {
    if (this.isOpen || !this.canUse()) return;
    this.isOpen = true; this.how = how; this.cx = 0; this.cy = 0; this.sel = -1; this.el.style.display = 'block';
    this.el.querySelector('.hint').textContent = how === 'mid' ? 'Move the mouse to pick · release to cast' : 'Move the mouse to pick · click / G to cast · Esc cancels';
    this.refresh(); this.g.audio.play('click');
  }
  close(cast) {
    if (!this.isOpen) return;
    this.isOpen = false; this.el.style.display = 'none';
    if (cast && this.sel >= 0) this.g.spells.cast(this.sel);
    this.sel = -1;
  }
  toggleKey() { if (this.isOpen) this.close(true); else this.open('key'); }
  cancel() { this.close(false); }

  refresh() {
    const sp = this.g.spells;
    this.slices.forEach((s, i) => {
      const c = sp.charges(SPELLS[i].el);
      s.querySelector('.n').textContent = c + ' left';
      s.classList.toggle('no', c <= 0);
      s.classList.toggle('on', i === this.sel);
    });
    const S = this.sel >= 0 ? SPELLS[this.sel] : null;
    this.hubIcon.textContent = S ? S.icon : '✦'; this.hubName.textContent = S ? ELEMENTS[S.el].name : 'Spells';
  }

  /* called every frame BEFORE the player moves, so we can steal the mouse movement */
  update() {
    if (!this.isOpen) return;
    const g = this.g, inp = g.input;
    if (!this.canUse()) { this.close(false); return; }
    if (inp.hit('Escape')) { this.cancel(); return; }
    /* move the virtual cursor and keep it inside the circle (radius 110 px) */
    this.cx += inp.dx * 0.9; this.cy += inp.dy * 0.9; inp.dx = 0; inp.dy = 0;
    const r = Math.hypot(this.cx, this.cy), MAXR = 110;
    if (r > MAXR) { this.cx *= MAXR / r; this.cy *= MAXR / r; }
    /* a dead zone in the middle: nothing is selected until you push a little */
    let sel = -1;
    if (r > 28) {
      const ang = Math.atan2(this.cy, this.cx) + Math.PI / 2;        // 0 = up, clockwise
      const n = SPELLS.length; sel = Math.round(((ang + Math.PI * 2) % (Math.PI * 2)) / (Math.PI * 2) * n) % n;
    }
    this.dot.style.left = (180 + this.cx) + 'px'; this.dot.style.top = (180 + this.cy) + 'px';
    if (sel !== this.sel) { this.sel = sel; this.refresh(); if (sel >= 0) g.audio.play('click'); }
    /* number keys still work while the wheel is open: they pick that slice at once */
    for (let i = 0; i < SPELLS.length; i++) if (inp.hit('Digit' + (i + 1))) { this.sel = i; this.close(true); return; }
  }
}
