/**
 * Inter-level Upgrade Screen formatted as a hardware Bill of Materials (BOM).
 */
import { UPGRADE_DEFS } from '../game/upgrades.js';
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

  function show(opts) {
    let tokens = opts.tokensAvailable;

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
            <button class="oc-menu-item" data-replay>
              <span>RETRY SECTOR</span>
              <span class="oc-item-meta">[R]</span>
            </button>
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
            render();
          }
        });
      });

      const continueBtn = overlay.querySelector('[data-continue]');
      const replayBtn = overlay.querySelector('[data-replay]');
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

    function onKey(e) {
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        cleanupKeys();
        hide();
        opts.onContinue();
      } else if (e.code === 'KeyR') {
        e.preventDefault();
        cleanupKeys();
        hide();
        opts.onReplay();
      }
    }

    function cleanupKeys() {
      window.removeEventListener('keydown', onKey);
    }

    render();
    overlay.classList.add('open');
    window.addEventListener('keydown', onKey);
  }

  function hide() {
    overlay.classList.remove('open');
  }

  function dispose() {
    overlay.remove();
  }

  return { show, hide, dispose };
}
