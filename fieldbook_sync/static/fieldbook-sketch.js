/* Digital field book. Every input remains owned by the existing review draft.
   This layer draws bearings only. Nothing here assigns a pipe, saves or uploads. */
(function (root) {
  'use strict';
  const center = 130, radius = 57, reach = 106;
  const valid = n => Number.isFinite(n) && n >= 0 && n <= 360;
  const angleText = n => String(Number(n.toFixed(6))) + '°';

  function bearing(written, badInput, grid) {
    const raw = String(written ?? '').trim();
    if (badInput || raw) {
      // A transcribed PointID, exponent or negative value must never wrap into a direction.
      if (badInput || !/^(?:\d{1,3}(?:\.\d*)?|\.\d+)$/.test(raw) || !valid(Number(raw))) {
        return { source: 'invalid', label: 'Check angle' };
      }
      return { source: 'written', degrees: Number(raw), label: 'Written' };
    }
    if (grid?.status === 'calculated' && valid(grid.calculated_deg) &&
        (grid.basis === 'projected_grid' || grid.basis === 'local_grid')) {
      return { source: 'grid', degrees: grid.calculated_deg,
        label: grid.basis === 'local_grid' ? 'Local grid' : 'Grid' };
    }
    return { source: 'missing', label: 'No azimuth' };
  }

  function pointOnRay(degrees, distance) {
    const t = (degrees % 360) * Math.PI / 180;
    return { x: center + Math.sin(t) * distance, y: center - Math.cos(t) * distance };
  }

  function ray(degrees) {
    if (!valid(degrees)) return null;
    return { start: pointOnRay(degrees, radius), end: pointOnRay(degrees, reach) };
  }

  // Separate pipe numbers when directions coincide. All rays keep their true angles.
  // The numbered selection list remains available even for exactly overlapping pipes.
  function drawing(readings, active) {
    const used = [], lines = [], labels = [];
    const order = readings.map((_, i) => i).filter(i => i !== active);
    if (readings[active]) order.unshift(active);
    for (const i of order) {
      const item = readings[i], points = ray(item.degrees);
      if (!points) continue;
      const {start: a, end: b} = points;
      const attrs = ' data-pipe-number="' + (i+1) + '" data-source="' + item.source +
        '" data-active="' + (i === active) + '"';
      const coords = 'x1="' + a.x + '" y1="' + a.y + '" x2="' + b.x + '" y2="' + b.y + '"';
      lines.push('<g class="fb-ray"' + attrs + '><title>Pipe ' + (i+1) + ' · ' +
        angleText(item.degrees) + ' · ' + item.label + '</title><line ' + coords +
        ' class="fb-stroke"/><line ' + coords + ' class="fb-hit"/><circle cx="' +
        a.x + '" cy="' + a.y + '" r="4"/></g>');
      if (used.some(p => Math.hypot(p.x-b.x, p.y-b.y) < 30)) continue;
      used.push(b);
      labels.push('<g class="fb-marker"' + attrs + ' transform="translate(' + b.x + ' ' + b.y +
        ')"><circle r="14"/><text y="5" text-anchor="middle">' + (i+1) + '</text></g>');
    }
    return lines.reverse().join('') + labels.join('');
  }

  const ticks = Array.from({length:36}, (_, i) =>
    '<path transform="rotate(' + (i*10) + ' 130 130)" d="M130 31v' + (i%9 === 0 ? 12 : i%3 === 0 ? 7 : 4) + '"/>').join('');

  const template = '<div class="fb-plot"><div class="fb-dial">' +
    '<svg viewBox="0 0 260 260" role="img" aria-label="Structure and pipe azimuths, clockwise from north">' +
    '<g class="fb-compass"><text x="18" y="18" text-anchor="middle">N</text>' +
    '<path d="M18 23l-7 21 7-5 7 5Z"/><path d="M18 27v26" fill="none" stroke="currentColor" stroke-width="2"/></g>' +
    '<g class="fb-ticks">' + ticks + '</g>' +
    '<circle class="fb-rim" cx="130" cy="130" r="57"/><g class="fb-rays"></g></svg></div>' +
    '<div class="fb-key" role="group" aria-label="Select a pipe to edit"></div>' +
    '<div class="fb-scale">Clockwise from north · No scale</div></div>';

  function mount(form) {
    const editors = form?.querySelector('#pipeEditors');
    const point = form?.querySelector('#editPointId');
    const pointLabel = point?.closest('label');
    const group = editors?.parentElement;
    if (!group || !pointLabel || !group.querySelector('#addPipeBtn')) return null;
    form.__fbSheet?.destroy();
    const sheet = document.createElement('section');
    sheet.className = 'fb-sheet';
    sheet.setAttribute('aria-label', 'Digital field book');
    sheet.innerHTML = template;
    const dial = sheet.querySelector('.fb-dial'), key = sheet.querySelector('.fb-key');
    const rays = sheet.querySelector('.fb-rays');
    const pointSlot = document.createComment('PointID field'), pipeSlot = document.createComment('Pipe fields');
    pointLabel.before(pointSlot);
    group.before(pipeSlot);
    pointLabel.before(sheet);
    dial.append(pointLabel);
    sheet.append(group);
    pointLabel.classList.add('fb-point');
    group.classList.add('fb-pipes');
    const previousLabel = point.getAttribute('aria-label');
    point.setAttribute('aria-label', 'Survey PointID');
    const previews = new WeakMap();
    let activeCard = null, previousCards = [];
    const cards = () => Array.from(editors.querySelectorAll('.pipe-card'));
    const abort = new AbortController();
    const listen = (node, name, fn) => node.addEventListener(name, fn, {signal:abort.signal});
    function update() {
      const list = cards();
      if (!list.includes(activeCard)) activeCard = list[0] || null;
      const active = list.indexOf(activeCard);
      const readings = list.map((card,i) => {
        card.classList.toggle('fb-active', i === active);
        const az = card.querySelector('.p-az'), dest = card.querySelector('.p-to');
        const grid = previews.get(dest);
        const fresh = grid && grid.source === point.value.trim() && grid.destination === dest.value.trim();
        return bearing(az.value, az.validity?.badInput, fresh ? grid.result : null);
      });
      rays.innerHTML = drawing(readings, active);
      if (list.length !== previousCards.length || list.some((card,i) => card !== previousCards[i]) || !key.childElementCount) {
        previousCards = list;
        key.replaceChildren();
        if (!list.length) {
          const empty = document.createElement('span');
          empty.textContent = 'Add a pipe to draw a connection.';
          key.append(empty);
        }
        list.forEach((card,i) => {
          const button = document.createElement('button');
          button.type = 'button';
          button.dataset.pipeNumber = String(i+1);
          button.append(document.createElement('b'), document.createElement('span'), document.createElement('small'));
          button.firstElementChild.textContent = String(i+1);
          key.append(button);
          const heading = card.querySelector('.row strong');
          if (heading) heading.textContent = 'Pipe ' + (i+1);
          const remove = card.querySelector('.remove-pipe');
          if (remove) remove.setAttribute('aria-label', 'Remove pipe ' + (i+1));
          // Keep the original accessible names while allowing compact field headings.
          for (const [sel, title] of [['.p-az','Written AZ (°)'],['.p-leader','Sketch (°)'],
            ['.p-to','To point'],['.p-dia','Size (in)'],['.p-dip','Dip / depth']]) {
            const input = card.querySelector(sel), text = input?.parentElement.firstChild;
            if (text?.nodeType === 3 && !input.hasAttribute('aria-label')) {
              input.setAttribute('aria-label', text.textContent.trim());
              text.textContent = title;
            }
          }
        });
      }
      readings.forEach((r,i) => {
        const button = key.children[i];
        button.dataset.source = r.source;
        button.setAttribute('aria-pressed', String(i === active));
        button.children[1].textContent = valid(r.degrees) ? angleText(r.degrees) : '—';
        button.lastElementChild.textContent = r.label;
        button.setAttribute('aria-label','Edit pipe ' + (i+1) + ', ' + r.label +
          (valid(r.degrees) ? ' ' + angleText(r.degrees) : ''));
      });
    }
    listen(sheet, 'focusin', e => {
      const card = e.target.closest('.pipe-card');
      if (card && card !== activeCard) { activeCard = card; update(); }
    });
    listen(sheet, 'click', e => {
      const target = e.target.closest('[data-pipe-number]');
      if (!target) return;
      const card = cards()[Number(target.dataset.pipeNumber)-1];
      if (!card) return;
      activeCard = card;
      update();
      const field = card.querySelector('.p-az');
      field.focus({preventScroll:true});
      field.scrollIntoView({block:'nearest'});
    });
    listen(sheet, 'input', e => {
      if (e.target === point || e.target.matches('.p-to,.p-az')) update();
    });
    listen(sheet, 'survey-grid-reading', e => {
      if (!e.target.matches('.p-to')) return;
      if (e.detail) previews.set(e.target,e.detail);
      else previews.delete(e.target);
      update();
    });
    const observer = new MutationObserver(records => {
      if (records.some(r => r.addedNodes.length)) activeCard = cards().at(-1);
      update();
    });
    observer.observe(editors, {childList:true});
    update();
    const controller = {
      destroy() {
        abort.abort();
        observer.disconnect();
        pointSlot.replaceWith(pointLabel);
        pipeSlot.replaceWith(group);
        pointLabel.classList.remove('fb-point');
        group.classList.remove('fb-pipes');
        if (previousLabel == null) point.removeAttribute('aria-label');
        else point.setAttribute('aria-label',previousLabel);
        sheet.remove();
        delete form.__fbSheet;
      },
    };
    form.__fbSheet = controller;
    return controller;
  }
  root.fieldBookSketch = {mount,bearing,pointOnRay,ray,drawing};
})(globalThis);
