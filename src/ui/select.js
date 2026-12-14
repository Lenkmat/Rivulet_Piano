const instances = new WeakMap();

function labelOf(select) {
  const option = select.options[select.selectedIndex];
  return option ? option.textContent.trim() : '';
}

function markActive(api) {
  for (const item of api.menu.children) {
    item.classList.toggle('active', item.dataset.value === api.select.value);
  }
}

function position(api) {
  const rect = api.trigger.getBoundingClientRect();
  api.menu.style.left = `${rect.left}px`;
  api.menu.style.width = `${rect.width}px`;
  api.menu.style.bottom = 'auto';
  api.menu.style.top = `${rect.bottom + 5}px`;
  if (window.innerHeight - rect.bottom < 200 && rect.top > 200) {
    api.menu.style.top = 'auto';
    api.menu.style.bottom = `${window.innerHeight - rect.top + 5}px`;
  }
}

function open(api) {
  if (api.open) return;
  api.open = true;
  api.menu.hidden = false;
  api.trigger.classList.add('open');
  api.trigger.setAttribute('aria-expanded', 'true');
  position(api);
}

function close(api) {
  if (!api.open) return;
  api.open = false;
  api.menu.hidden = true;
  api.trigger.classList.remove('open');
  api.trigger.setAttribute('aria-expanded', 'false');
}

export function refreshCustomSelect(id) {
  const select = document.getElementById(id);
  const api = select && instances.get(select);
  if (!api) return;
  api.menu.replaceChildren();
  for (const option of select.options) {
    const item = document.createElement('li');
    item.className = 'cs-option';
    item.setAttribute('role', 'option');
    item.dataset.value = option.value;
    item.textContent = option.textContent.trim();
    item.addEventListener('click', (event) => {
      event.stopPropagation();
      select.value = option.value;
      select.dispatchEvent(new Event('change', { bubbles: true }));
      close(api);
    });
    api.menu.appendChild(item);
  }
  api.label.textContent = labelOf(select);
  markActive(api);
}

function createCustomSelect(select) {
  if (!select || instances.has(select)) return;
  const slot = document.querySelector(`.cs[data-for="${select.id}"]`);
  if (!slot) return;

  const trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.className = 'cs-trigger';
  trigger.setAttribute('aria-haspopup', 'listbox');
  trigger.setAttribute('aria-expanded', 'false');
  const label = document.createElement('span');
  label.className = 'cs-label';
  const arrow = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  arrow.setAttribute('class', 'cs-arrow');
  arrow.setAttribute('viewBox', '0 0 16 16');
  arrow.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', 'M4 6l4 4 4-4');
  path.setAttribute('fill', 'none');
  path.setAttribute('stroke', 'currentColor');
  path.setAttribute('stroke-width', '1.4');
  path.setAttribute('stroke-linecap', 'round');
  path.setAttribute('stroke-linejoin', 'round');
  arrow.appendChild(path);
  trigger.append(label, arrow);
  slot.appendChild(trigger);

  const menu = document.createElement('ul');
  menu.className = 'cs-menu';
  menu.setAttribute('role', 'listbox');
  menu.hidden = true;
  document.body.appendChild(menu);

  const api = { select, trigger, menu, label, open: false };
  instances.set(select, api);
  refreshCustomSelect(select.id);

  trigger.addEventListener('click', (event) => {
    event.stopPropagation();
    if (api.open) close(api);
    else open(api);
  });
  trigger.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      close(api);
      return;
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    if (!api.open) {
      open(api);
      return;
    }
    const items = [...api.menu.children];
    if (!items.length) return;
    const current = items.findIndex((item) => item.classList.contains('active'));
    const step = event.key === 'ArrowDown' ? 1 : -1;
    const next = (current + step + items.length) % items.length;
    items[next].click();
  });
  document.addEventListener('pointerdown', (event) => {
    if (!api.open) return;
    if (trigger.contains(event.target) || menu.contains(event.target)) return;
    close(api);
  }, true);
  select.addEventListener('change', () => {
    label.textContent = labelOf(select);
    markActive(api);
  });
  window.addEventListener('resize', () => { if (api.open) position(api); });
  window.addEventListener('scroll', () => { if (api.open) position(api); }, true);
}

export function initCustomSelects(root = document) {
  for (const slot of root.querySelectorAll('.cs[data-for]')) {
    createCustomSelect(document.getElementById(slot.dataset.for));
  }
}
