/**
 * Inter-level Upgrade Screen formatted as a hardware Bill of Materials (BOM).
 */
import { UPGRADE_DEFS } from '../game/upgrades.js';
import { getBindings, keyLabel } from '../game/bindings.js';

const restartCodes = () => getBindings().restart || ['KeyR'];
import { formatTimeMs, formatDeltaMs } from './styles.js';

const PART_NUMBERS = {
  heatsink: 'PN-HS01',
  dash: 'PN-CD02',
  tripleJump: 'PN-TJ03',
};

/**
 * @param {HTMLElement} uiRoot
 */
export function createUpgradeScreen(uiRoot) {
  const overlay = document.createElement('div');
  overlay.className = 'oc-menu-layer';
  uiRoot.appendChild(overlay);

  let activeCleanup = null;
  function show(opts) {
    activeCleanup?.();
    let tokens = opts.tokensAvailable;
    // Review G, 7: after a purchase, RETRY SECTOR would take back this zone's tokens that paid for it (or let them
    // buy a second part), so retrying is only offered before anything is bought
    let bought = false;
    // Review round A, finding 7: the BOM screen is a navigable list (keys + gamepad), INSTALL buttons included.
    let selKey = 'continue';
    let navItems = [];

    function render() {
      const hasPrevBest = typeof opts.prevBestTime === 'number' && Number.isFinite(opts.prevBestTime);
      const delta = hasPrevBest ? opts.clearTime - opts.prevBestTime : 0;
      const deltaCls = delta <= 0 ? 'oc-delta-good' : 'oc-delta-bad';
      const deltaHtml = hasPrevBest
        ? `<span class="${deltaCls}">DELTA ${formatDeltaMs(delta)}</span>`
        : `<span class="oc-delta-good">FIRST CLEAR</span>`;

      const rows = UPGRADE_DEFS.map((def) => {
        const owned = Boolean(opts.upgrades[def.id]);
        const canBuy = !owned && tokens >= def.cost;
        const pn = PART_NUMBERS[def.id] || 'PN-000';
        return `
          <tr>
            <td class="oc-bom-pn">${pn}</td>
            <td>
              <div>${def.name.toUpperCase()}</div>
              <div style="font-size:11px;color:var(--ink-dim);margin-top:2px">${def.desc}</div>
            </td>
            <td class="oc-bom-cost">${def.cost} TKN</td>
            <td style="text-align:right">
              <button class="oc-inline-btn ${owned ? 'installed' : ''}" data-buy="${def.id}" ${owned || !canBuy ? 'disabled' : ''}>
                ${owned ? '[INSTALLED]' : '[INSTALL]'}
              </button>
            </td>
          </tr>
        `;
      }).join('');

      overlay.innerHTML = `
        <div class="oc-menu-col wide">
          <div class="oc-label oc-spec-kicker">SECTOR CLEARED // ${opts.levelTitle}</div>
          <h1 class="oc-menu-title" style="font-size:32px;margin-bottom:4px">BILL OF MATERIALS</h1>
          <div style="display:flex;gap:24px;flex-wrap:wrap;font-size:13px;color:var(--ink-dim);margin-bottom:8px">
            <span>CLEAR T+ ${formatTimeMs(opts.clearTime)} ${opts.isNewBest ? '(PB)' : ''}</span>
            <span>BEST T+ ${formatTimeMs(opts.bestTime)}</span>
            ${deltaHtml}
            <span style="color:var(--gold)">TOKENS ${String(tokens).padStart(2, '0')}</span>
          </div>
          <div style="font-size:11px;color:var(--copper);letter-spacing:0.05em;margin-bottom:6px">
            AGENT/7B › SPEND RECOVERED TOKENS TO UPGRADE DRONE HARDWARE BEFORE THE NEXT SECTOR.
          </div>

          <table class="oc-bom-table">
            <thead>
              <tr>
                <th>PART NO</th>
                <th>COMPONENT / SPEC</th>
                <th>COST</th>
                <th style="text-align:right">STATUS</th>
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>

          <div class="oc-menu-list">
            <button class="oc-menu-item selected" data-continue>
              <span>${opts.hasNextLevel ? 'PROCEED TO NEXT SECTOR' : 'REPLAY RUN'}</span>
              <span class="oc-item-meta">[ENTER]</span>
            </button>
            ${bought ? '' : `<button class="oc-menu-item" data-replay>
              <span>RETRY SECTOR</span>
              <span class="oc-item-meta">[${keyLabel(restartCodes()[0])}]</span>
            </button>`}
          </div>
        </div>
      `;

      overlay.querySelectorAll('[data-buy]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = btn.getAttribute('data-buy');
          const def = UPGRADE_DEFS.find((d) => d.id === id);
          if (!def) return;
          if (opts.onBuy(def.id, def.cost)) {
            tokens -= def.cost;
            bought = true;
            selKey = 'afterbuy'; // review C, 11: keep the focus on the parts list, not CONTINUE
            render();
          }
        });
      });

      const continueBtn = overlay.querySelector('[data-continue]');
      const replayBtn = overlay.querySelector('[data-replay]');
      navItems = [...overlay.querySelectorAll('[data-buy]:not([disabled])'), continueBtn, replayBtn].filter(Boolean);
      applySel();
      continueBtn?.addEventListener('click', () => {
        cleanupKeys();
        hide();
        opts.onContinue();
      });
      replayBtn?.addEventListener('click', () => {
        cleanupKeys();
        hide();
        opts.onReplay();
      });
    }

    const keyOf = (el) => (el?.hasAttribute('data-buy') ? `buy:${el.getAttribute('data-buy')}` : el?.hasAttribute('data-replay') ? 'replay' : 'continue');
    function applySel() {
      if (!navItems.some((el) => keyOf(el) === selKey)) {
        const nextBuy = selKey === 'afterbuy' && navItems.find((el) => el.hasAttribute('data-buy'));
        selKey = nextBuy ? keyOf(nextBuy) : 'continue';
      }
      for (const el of navItems) {
        const on = keyOf(el) === selKey;
        el.classList.toggle('selected', on);
        el.classList.toggle('oc-nav-focus', on);
      }
    }
    function moveSel(d) {
      if (!navItems.length) return;
      const i = Math.max(0, navItems.findIndex((el) => keyOf(el) === selKey));
      selKey = keyOf(navItems[(i + d + navItems.length) % navItems.length]);
      applySel();
    }

    function onKey(e) {
      if (e.repeat) return; // holding Space into the exit vent must not skip this screen
      if (e.code === 'ArrowDown' || e.code === 'KeyS') {
        e.preventDefault();
        moveSel(1);
      } else if (e.code === 'ArrowUp' || e.code === 'KeyW') {
        e.preventDefault();
        moveSel(-1);
      } else if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        const el = navItems.find((x) => keyOf(x) === selKey);
        if (el) el.click();
        else {
          cleanupKeys();
          hide();
          opts.onContinue();
        }
      } else if (restartCodes().includes(e.code) && !bought) {
        e.preventDefault();
        cleanupKeys();
        hide();
        opts.onReplay();
      }
    }

    // Gamepad: d-pad / stick up-down moves, A picks, B retries is too destructive so B does nothing here
    let padRaf = 0;
    let padPrev = null;
    let stickHeld = 2;
    function padTick() {
      padRaf = requestAnimationFrame(padTick);
      const gp = [...(navigator.getGamepads?.() || [])].find((p) => p && p.connected && p.mapping === 'standard');
      if (!gp) {
        padPrev = null;
        return;
      }
      const pressed = gp.buttons.map((b) => b.pressed);
      const fire = (code) => onKey({ code, repeat: false, preventDefault() {} });
      if (padPrev) {
        if (pressed[12] && !padPrev[12]) fire('ArrowUp');
        if (pressed[13] && !padPrev[13]) fire('ArrowDown');
        if (pressed[0] && !padPrev[0]) fire('Enter');
      }
      padPrev = pressed;
      const y = gp.axes[1] || 0;
      const dir = y > 0.55 ? 1 : y < -0.55 ? -1 : 0;
      // stickHeld starts as "held" (2), so a stick pushed while entering the exit can't move the selection (review B, 2)
      if (stickHeld === 2) {
        if (dir === 0) stickHeld = 0;
        return;
      }
      if (dir && dir !== stickHeld) fire(dir > 0 ? 'ArrowDown' : 'ArrowUp');
      stickHeld = dir;
    }

    function cleanupKeys() {
      window.removeEventListener('keydown', onKey);
      cancelAnimationFrame(padRaf);
    }

    render();
    overlay.classList.add('open');
    window.addEventListener('keydown', onKey);
    if (typeof navigator !== 'undefined' && navigator.getGamepads) padRaf = requestAnimationFrame(padTick);
    activeCleanup = cleanupKeys;
  }

  function hide() {
    overlay.classList.remove('open');
    activeCleanup?.();
    activeCleanup = null;
  }

  function dispose() {
    overlay.remove();
  }

  return { show, hide, dispose };
}
