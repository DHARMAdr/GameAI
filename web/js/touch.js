/*
 * web/js/touch.js - on-screen controls for phones and tablets
 * ----------------------------------------------------------------------------------------
 * WHY: phones have no keyboard or mouse. These controls make the same game playable by touch.
 * HOW: the game already understands keys (W/A/S/D, Space, F, 1-7...) and the mouse, so this file
 *      simply PRETENDS to press them:
 *        - left thumb: a joystick -> holds W/A/S/D while the knob is pushed that way
 *        - right thumb: drag anywhere on the free screen area -> looks around (adds to input.dx/dy)
 *        - buttons: Jump/Up (Space), Down (Shift, for dragons), Use (F), Attack/Fire (mouse button),
 *          Run, Menu, Map, Bag and the seven spells (keys 1-7)
 *      Pointer Events are used so several fingers work at once (walk + look + cast).
 *      The controls hide themselves when a menu or panel is open, so normal taps work there.
 * Only active on touch devices (isTouch()). On a PC nothing here is created.
 * IMPROVE: let players move/resize the buttons, add a left-handed layout, haptic buzz on spells
 *      (navigator.vibrate), gyroscope look, and a "tap an NPC to talk" shortcut.
 */
export const isTouch = () => (typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches) || 'ontouchstart' in window;

const CSS = `
#touch{position:fixed;inset:0;z-index:9;display:none;touch-action:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none}
#touch .zone{position:absolute;top:0;bottom:0;touch-action:none}
#touch .stick{pointer-events:none;position:absolute;left:28px;bottom:28px;width:130px;height:130px;border-radius:50%;background:rgba(255,255,255,.10);border:2px solid rgba(255,255,255,.35)}
#touch .knob{position:absolute;left:35px;top:35px;width:60px;height:60px;border-radius:50%;background:rgba(255,255,255,.38)}
#touch .b{position:absolute;width:58px;height:58px;border-radius:50%;background:rgba(20,22,34,.6);border:2px solid rgba(255,255,255,.4);color:#fff;font:600 13px system-ui,sans-serif;display:flex;align-items:center;justify-content:center;touch-action:none}
#touch .b.on{background:rgba(255,255,255,.4)}
#touch .sp{width:40px;height:40px;font-size:18px}
body.touch #spellbar{display:none!important}

body.touch #minimap{width:120px!important;height:120px!important}
body.touch #elements{transform:scale(.62);transform-origin:bottom center;bottom:2px!important}
`;
const BTN = [  // id, label, css position, type
  ['jump', '⤒', 'right:26px;bottom:110px', 'key', 'Space'],
  ['down', '⤓', 'right:96px;bottom:150px', 'key', 'ShiftLeft', 'ride'],
  ['atk', '⚔', 'right:96px;bottom:60px;width:70px;height:70px', 'mouse'],
  ['power', '✦', 'right:100px;bottom:170px', 'tap', 'KeyX'],         // hero power
  ['fly', '🕊', 'right:26px;bottom:176px', 'tap', 'KeyZ'],           // toggle flight (winged heroes)
  ['time', '☀', 'left:236px;top:88px;width:46px;height:46px', 'tap', 'KeyN'],
  ['weather', '☂', 'left:290px;top:88px;width:46px;height:46px', 'tap', 'KeyB'],
  ['use', 'F', 'right:26px;bottom:34px', 'tap', 'KeyF'],
  ['roll', '↻', 'right:176px;bottom:34px', 'tap', 'KeyQ'],          // dodge roll
  ['talk', 'E', 'right:176px;bottom:100px', 'tap', 'KeyE'],         // talk to villagers / quest givers
  ['block', '🛡', 'right:176px;bottom:166px', 'rmouse'],            // hold to block
  ['quests', 'J', 'left:182px;top:88px;width:46px;height:46px', 'tap', 'KeyJ'],
  ['run', '»', 'left:176px;bottom:30px', 'toggle', 'ShiftLeft'],
  ['menu', '☰', 'left:14px;top:88px;width:46px;height:46px', 'menu'],
  ['map', '🗺', 'left:70px;top:88px;width:46px;height:46px', 'tap', 'KeyM'],
  ['bag', '🎒', 'left:126px;top:88px;width:46px;height:46px', 'tap', 'KeyI'],
];

export class TouchControls {
  constructor(game) {
    this.g = game; this.keys = new Set(); this.look = null; this.stick = null;
    document.body.classList.add('touch');
    const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    const root = this.root = document.createElement('div'); root.id = 'touch'; document.body.appendChild(root);
    root.innerHTML = '<div class="zone" id="tzone" style="left:0;right:0"></div><div class="stick"><div class="knob"></div></div>';
    this.zone = root.querySelector('#tzone'); this.base = root.querySelector('.stick'); this.knob = root.querySelector('.knob');
    this.zone.addEventListener('pointerdown', (e) => this.down(e)); addEventListener('pointermove', (e) => this.move(e));
    addEventListener('pointerup', (e) => this.up(e)); addEventListener('pointercancel', (e) => this.up(e));
    for (const [id, label, pos, type, code, only] of BTN) this.button(id, label, pos, type, code, only);
    SPELL_ICONS.forEach((ic, i) => this.button('s' + i, ic, `left:calc(50% - 154px + ${i * 44}px);top:10px`, 'tap', 'Digit' + (i + 1), null, 'sp'));
    setInterval(() => this.refresh(), 250);
  }
  /* pretend a key was pressed or released */
  key(code, on) { if (on === this.keys.has(code)) return; on ? this.keys.add(code) : this.keys.delete(code); dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { code, key: code, bubbles: true })); }
  tap(code) { this.key(code, true); setTimeout(() => this.key(code, false), 60); }
  button(id, label, pos, type, code, only, cls = '') {
    const b = document.createElement('div'); b.className = 'b ' + cls; b.textContent = label; b.style.cssText = pos; b.dataset.only = only || ''; this.root.appendChild(b);
    const g = this.g;
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation(); b.setPointerCapture(e.pointerId); b.classList.add('on');
      if (type === 'key') this.key(code, true); else if (type === 'tap') this.tap(code);
      else if (type === 'toggle') { const on = !this.keys.has(code); this.key(code, on); b.classList.toggle('on', on); return; }
      else if (type === 'mouse') { g.canvas.dispatchEvent(new MouseEvent('mousedown', { button: 0, bubbles: true })); }
      else if (type === 'rmouse') { g.canvas.dispatchEvent(new MouseEvent('mousedown', { button: 2, bubbles: true })); }
      else if (type === 'menu') g.pause();
    });
    const end = (e) => { if (type === 'toggle') return; b.classList.remove('on'); if (type === 'key') this.key(code, false); if (type === 'mouse') dispatchEvent(new MouseEvent('mouseup', { button: 0 })); if (type === 'rmouse') dispatchEvent(new MouseEvent('mouseup', { button: 2 })); };
    b.addEventListener('pointerup', end); b.addEventListener('pointercancel', end);
  }
  /* the free area: left third = joystick (appears where you touch), the rest = look */
  down(e) {
    e.preventDefault();
    if (e.clientX < innerWidth * 0.38 && !this.stick) {
      this.stick = { id: e.pointerId, x: e.clientX, y: e.clientY };
      this.base.style.left = (e.clientX - 65) + 'px'; this.base.style.top = (e.clientY - 65) + 'px'; this.base.style.bottom = 'auto'; this.knob.style.left = '35px'; this.knob.style.top = '35px';
    } else if (!this.look) this.look = { id: e.pointerId, x: e.clientX, y: e.clientY };
  }
  move(e) {
    if (this.stick && e.pointerId === this.stick.id) {
      let dx = e.clientX - this.stick.x, dy = e.clientY - this.stick.y; const d = Math.hypot(dx, dy), R = 55; if (d > R) { dx *= R / d; dy *= R / d; }
      this.knob.style.left = (35 + dx) + 'px'; this.knob.style.top = (35 + dy) + 'px';
      this.key('KeyW', dy < -18); this.key('KeyS', dy > 18); this.key('KeyA', dx < -18); this.key('KeyD', dx > 18);
    } else if (this.look && e.pointerId === this.look.id) {
      const I = this.g.input; if (!I.enabled) return;
      I.dx += (e.clientX - this.look.x) * 1.4; I.dy += (e.clientY - this.look.y) * 1.4; this.look.x = e.clientX; this.look.y = e.clientY;
    }
  }
  up(e) {
    if (this.stick && e.pointerId === this.stick.id) { this.stick = null; for (const k of ['KeyW', 'KeyS', 'KeyA', 'KeyD']) this.key(k, false); this.base.style.left = '28px'; this.base.style.top = 'auto'; this.base.style.bottom = '28px'; this.knob.style.left = this.knob.style.top = '35px'; }
    if (this.look && e.pointerId === this.look.id) this.look = null;
  }
  /* show only while actually playing; the Down button only while riding a dragon */
  refresh() {
    const g = this.g, on = g.mode === 'playing' && !!g.w;
    this.root.style.display = on ? 'block' : 'none';
    if (!on) { for (const k of [...this.keys]) this.key(k, false); return; }
    const ride = !!(g.dragons && g.dragons.mount);
    for (const b of this.root.querySelectorAll('.b')) if (b.dataset.only === 'ride') b.style.display = ride ? 'flex' : 'none';
  }
}
const SPELL_ICONS = ['🔥', '🌀', '🌪', '❄', '⚡', '💨', '🌱'];
