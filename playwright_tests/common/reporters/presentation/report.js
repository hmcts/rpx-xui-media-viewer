/* Progressive presentation only: native Odhín remains the source of result data. */
document.addEventListener('DOMContentLoaded', () => {
  const dashboard = document.querySelector('#TabDashboard > .container-fluid > .row');
  if (!dashboard) return;
  dashboard.classList.add('report-grid');
  document.body.classList.add('report-compact');
  const density = document.createElement('button');
  density.type = 'button';
  density.className = 'report-density';
  density.textContent = 'Compact view';
  density.setAttribute('aria-pressed', 'true');
  density.addEventListener('click', () => {
    const compact = document.body.classList.toggle('report-compact');
    density.setAttribute('aria-pressed', String(compact));
  });
  const reset = document.createElement('button');
  reset.type = 'button';
  reset.className = 'report-reset';
  reset.textContent = 'Reset layout';
  reset.addEventListener('click', () => {
    resetPanelOrder();
    dashboard.querySelectorAll('.report-panel').forEach((panel) => {
      panel.style.removeProperty('--panel-width');
      panel.style.removeProperty('--panel-height');
      panel.classList.remove('panel-sized', 'panel-expanded');
      const expand = panel.querySelector('.panel-expand');
      expand.setAttribute('aria-pressed', 'false');
      expand.setAttribute('aria-label', `Expand ${expand.dataset.title}`);
      expand.textContent = '↗';
    });
  });
  document.querySelector('.tab')?.append(density, reset);
  const cards = [...dashboard.children].filter((column) => column.querySelector('.odhin-thin-border .info-box-header'));
  cards.forEach((column, index) => {
    column.classList.add('report-panel');
    if (column.classList.contains('col-12') && !column.classList.contains('col-xl-6')) {
      column.classList.add('report-panel-wide');
    }
    column.dataset.panel = index;
    const header = column.querySelector('.info-box-header');
    if (!header) return;
    const title = header.textContent.trim();
    const expand = document.createElement('button');
    expand.type = 'button';
    expand.dataset.title = title;
    expand.className = 'panel-expand';
    expand.textContent = '↗';
    expand.setAttribute('aria-label', `Expand ${title}`);
    expand.setAttribute('aria-pressed', 'false');
    expand.addEventListener('click', () => {
      const expanded = column.classList.toggle('panel-expanded');
      expand.setAttribute('aria-pressed', String(expanded));
      expand.setAttribute('aria-label', `${expanded ? 'Restore' : 'Expand'} ${title}`);
      expand.textContent = expanded ? '↙' : '↗';
    });
    header.append(expand);
    const resize = document.createElement('button');
    resize.type = 'button';
    resize.className = 'panel-resize';
    resize.textContent = '◢';
    resize.setAttribute('aria-label', `Resize ${title}`);
    resize.title = 'Drag to resize. Arrow keys adjust size; Home resets this panel.';
    const setSize = (width, height) => {
      column.classList.remove('panel-expanded');
      column.classList.add('panel-sized');
      expand.setAttribute('aria-pressed', 'false');
      expand.setAttribute('aria-label', `Expand ${title}`);
      expand.textContent = '↗';
      column.style.setProperty('--panel-width', `${Math.min(dashboard.clientWidth, Math.max(320, width))}px`);
      column.style.setProperty('--panel-height', `${Math.max(180, height)}px`);
    };
    resize.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return;
      event.preventDefault();
      resize.focus();
      const start = column.getBoundingClientRect();
      const x = event.clientX;
      const y = event.clientY;
      resize.setPointerCapture(event.pointerId);
      document.body.classList.add('report-resizing');
      resize.onpointermove = (move) => setSize(start.width + move.clientX - x, start.height + move.clientY - y);
      resize.onlostpointercapture = () => {
        resize.onpointermove = null;
        document.body.classList.remove('report-resizing');
      };
    });
    resize.addEventListener('keydown', (event) => {
      if (event.key === 'Home') {
        column.style.removeProperty('--panel-width');
        column.style.removeProperty('--panel-height');
        column.classList.remove('panel-sized');
      } else if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) {
        const bounds = column.getBoundingClientRect();
        setSize(
          bounds.width + (event.key === 'ArrowRight' ? 24 : event.key === 'ArrowLeft' ? -24 : 0),
          bounds.height + (event.key === 'ArrowDown' ? 24 : event.key === 'ArrowUp' ? -24 : 0)
        );
      } else return;
      event.preventDefault();
    });
    column.querySelector('.odhin-thin-border').append(resize);
  });

  // Store only panel order; report data remains untouched.
  const defaultOrder = cards.slice().sort((a, b) => Number(getComputedStyle(a).order) - Number(getComputedStyle(b).order));
  const orderKey = `odhin-panel-order:${location.pathname}`;
  const applyOrder = (panels) =>
    panels.forEach((panel) => {
      panel.style.order = '0';
      dashboard.append(panel);
    });
  const saveOrder = () => {
    try {
      localStorage.setItem(orderKey, JSON.stringify([...dashboard.querySelectorAll(':scope > .report-panel')].map((panel) => panel.dataset.panel)));
    } catch {
      /* Storage may be disabled in published reports. */
    }
  };
  const resetPanelOrder = () => {
    applyOrder(defaultOrder);
    try {
      localStorage.removeItem(orderKey);
    } catch {
      /* Layout still resets in memory. */
    }
  };
  applyOrder(defaultOrder);
  try {
    const saved = JSON.parse(localStorage.getItem(orderKey));
    if (
      Array.isArray(saved) &&
      saved.length === cards.length &&
      new Set(saved).size === cards.length &&
      saved.every((id) => cards.some((panel) => panel.dataset.panel === id))
    ) {
      applyOrder(saved.map((id) => cards.find((panel) => panel.dataset.panel === id)));
    }
  } catch {
    /* Ignore unavailable or outdated saved layout. */
  }
  const announcement = document.createElement('span');
  announcement.className = 'visually-hidden';
  announcement.setAttribute('aria-live', 'polite');
  dashboard.before(announcement);
  cards.forEach((panel) => {
    const header = panel.querySelector('.info-box-header');
    const title = panel.querySelector('.panel-expand').dataset.title;
    const move = document.createElement('button');
    move.type = 'button';
    move.className = 'panel-move';
    move.textContent = '⠿';
    move.setAttribute('aria-label', `Move ${title}`);
    move.title = 'Drag to rearrange. Arrow keys move this panel earlier or later.';
    header.insertBefore(move, header.querySelector('.panel-expand'));
    const finish = () => {
      saveOrder();
      move.focus({ preventScroll: true });
      announcement.textContent = `${title}: panel ${[...dashboard.querySelectorAll(':scope > .report-panel')].indexOf(panel) + 1} of ${cards.length}`;
    };
    move.addEventListener('keydown', (event) => {
      if (!['ArrowLeft', 'ArrowUp', 'ArrowRight', 'ArrowDown'].includes(event.key)) return;
      event.preventDefault();
      const earlier = ['ArrowLeft', 'ArrowUp'].includes(event.key);
      const ordered = [...dashboard.querySelectorAll(':scope > .report-panel')];
      const neighbour = ordered[ordered.indexOf(panel) + (earlier ? -1 : 1)];
      if (!neighbour) return;
      dashboard.insertBefore(panel, earlier ? neighbour : neighbour.nextElementSibling);
      finish();
      move.scrollIntoView({ block: 'center' });
    });
    move.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return;
      event.preventDefault();
      move.setPointerCapture(event.pointerId);
      const startX = event.clientX,
        startY = event.clientY;
      let target, after;
      const clean = () => {
        panel.classList.remove('panel-dragging');
        panel.style.removeProperty('transform');
        target?.classList.remove('panel-drop-target');
        move.onpointermove = move.onpointerup = move.onpointercancel = move.onlostpointercapture = null;
      };
      move.onpointermove = (pointer) => {
        panel.classList.add('panel-dragging');
        panel.style.transform = `translate(${pointer.clientX - startX}px, ${pointer.clientY - startY}px)`;
        target?.classList.remove('panel-drop-target');
        target = document.elementFromPoint(pointer.clientX, pointer.clientY)?.closest('.report-panel');
        if (!cards.includes(target) || target === panel) {
          target = null;
          return;
        }
        const bounds = target.getBoundingClientRect();
        after = pointer.clientY > bounds.y + bounds.height / 2;
        target.classList.add('panel-drop-target');
      };
      move.onpointerup = () => {
        if (target) dashboard.insertBefore(panel, after ? target.nextElementSibling : target);
        clean();
        finish();
      };
      move.onpointercancel = move.onlostpointercapture = clean;
    });
  });

  // Make native div-based controls operable with the keyboard without replacing their handlers.
  [
    ['#theme-toggle', 'Toggle colour theme'],
    ['.modal-info-btn', 'About this report'],
  ].forEach(([selector, label]) => {
    const control = document.querySelector(selector);
    if (!control) return;
    control.setAttribute('role', 'button');
    control.setAttribute('aria-label', label);
    control.tabIndex = 0;
    control.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        control.click();
      }
    });
  });

  const testResults = document.querySelector('#test-list-table')?.closest('.table-responsive');
  if (testResults) {
    testResults.classList.add('report-test-scroll');
    testResults.setAttribute('role', 'region');
    testResults.setAttribute('aria-label', 'Scrollable test results');
    testResults.tabIndex = 0;
  }
  document.querySelectorAll('#test-list-table .test-row-result[data-bs-toggle="modal"] td:first-child').forEach((title) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'test-detail-link';
    button.setAttribute('aria-haspopup', 'dialog');
    button.append(...title.childNodes);
    title.append(button);
  });
  document.querySelectorAll('#TabDashboard :is(.table-responsive, .odhin-feature-overview-table)').forEach((region) => {
    region.tabIndex = 0;
    region.setAttribute('role', 'region');
    region.setAttribute('aria-label', 'Scrollable report table');
  });
});
