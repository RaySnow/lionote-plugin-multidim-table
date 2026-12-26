function node(tag, className, text = '') {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = text;
  return element;
}

function button(ctx, className, label, symbol, run) {
  const control = node('button', className);
  control.type = 'button';
  control.title = label;
  control.setAttribute('aria-label', label);
  if (symbol) control.append(ctx.icon(symbol));
  control.addEventListener('click', () => Promise.resolve().then(run).catch(ctx.report));
  return control;
}

function orderedRecords({data, view}) {
  if (!Array.isArray(view.order)) return data.records;
  const remaining = new Map(data.records.map(row => [row.id, row]));
  const ordered = [];
  for (const id of view.order) {
    if (remaining.has(id)) {
      ordered.push(remaining.get(id));
      remaining.delete(id);
    }
  }
  return ordered.concat([...remaining.values()]);
}

// 只移动一条记录，按看板顺序存最短前缀，剩余记录按表格原序补齐。
function moveRecord(ctx, rows, row, target, before) {
  const {data, view} = ctx;
  // 当前顺序已满足落点时，仅需更新分组值。
  const currentNext = rows.slice(rows.indexOf(row) + 1).find(item => (item.cells[view.groupBy] ?? null) === target.id);
  if (before !== currentNext) {
    const next = rows.filter(item => item !== row);
    const start = before ? next.indexOf(before) : next.indexOf(target.rows.at(-1)) + 1;
    next.splice(start, 0, row);
    const rank = new Map(data.records.map((item, i) => [item, i]));
    let prefix = next.length;
    while (prefix > 1 && rank.get(next[prefix - 2]) < rank.get(next[prefix - 1])) prefix--;
    if (prefix === 1) delete view.order;
    else view.order = next.slice(0, prefix - 1).map(item => item.id);
  }
  if (target.id === null) delete row.cells[view.groupBy];
  else row.cells[view.groupBy] = target.id;
  ctx.refresh('board-card-' + row.id);
  const moved = [...ctx.content.querySelectorAll('.board-item')].find(item => item.dataset.row === row.id);
  moved?.scrollIntoView({block: 'nearest', inline: 'nearest'});
}

function moveDialog(ctx, columns, source, row, title, move) {
  const {tr} = ctx;
  const dialog = node('dialog', 'entry-panel compact board-dialog');
  const heading = tr('移动记录', 'Move record');
  dialog.setAttribute('aria-label', heading);
  const list = node('select', '');
  const position = node('select', '');
  for (const column of columns) {
    list.add(new Option(column.name, column.id ?? '', false, column === source));
  }
  function updatePositions() {
    const target = columns[list.selectedIndex];
    position.replaceChildren();
    for (const [index, item] of target.rows.entries()) {
      if (item === row) continue;
      position.add(new Option(tr('在「' + title(item) + '」之前', 'Before “' + title(item) + '”'), String(index)));
    }
    position.add(new Option(tr('组末尾', 'End of group'), 'end'));
    position.selectedIndex = target === source ? source.rows.indexOf(row) : position.length - 1;
  }
  list.addEventListener('change', updatePositions);
  updatePositions();
  const destination = node('label', 'entry-full', tr('目标分组', 'Destination group'));
  const order = node('label', 'entry-full', tr('插入位置', 'Position'));
  destination.append(list);
  order.append(position);
  const fields = node('div', 'entry-fields');
  fields.append(destination, order);
  const footer = node('footer', 'entry-actions');
  const confirm = button(ctx, 'primary', tr('移动', 'Move'), null, () => dialog.close('move'));
  const cancel = button(ctx, 'secondary', tr('取消', 'Cancel'), null, () => dialog.close());
  confirm.textContent = confirm.title;
  cancel.textContent = cancel.title;
  footer.append(cancel, confirm);
  dialog.append(node('h2', '', heading), node('p', '', title(row)), fields, footer);
  let composing = false;
  dialog.addEventListener('compositionstart', () => { composing = true; });
  dialog.addEventListener('compositionend', () => { composing = false; });
  dialog.addEventListener('keydown', event => {
    if (event.isComposing || event.keyCode === 229 || composing) {
      event.stopPropagation();
      if (event.key === 'Escape' || event.key === 'Enter') event.preventDefault();
    }
  });
  dialog.addEventListener('cancel', event => {
    if (composing) event.preventDefault();
  });
  dialog.addEventListener('close', () => {
    dialog.remove();
    if (dialog.returnValue !== 'move') return;
    const target = columns[list.selectedIndex];
    const before = position.value === 'end' ? undefined : target.rows[Number(position.value)];
    if (target === source && before === source.rows[source.rows.indexOf(row) + 1]) return;
    Promise.resolve().then(() => move(row, target, before)).catch(ctx.report);
  });
  ctx.content.append(dialog);
  dialog.showModal();
}

function tools(ctx, fields, group) {
  const {tr, view, icon} = ctx;
  if (fields.length) {
    const label = node('label', 'tool board-group');
    const picker = node('select', 'board-picker');
    picker.dataset.action = 'group';
    picker.dataset.focus = 'board-group';
    picker.setAttribute('aria-label', tr('分组字段', 'Group by'));
    if (!group) picker.add(new Option(tr('选择分组字段', 'Choose a field'), ''));
    for (const field of fields) picker.add(new Option(field.name, field.id, false, group === field));
    picker.addEventListener('change', () => changeGroup(ctx, picker.value));
    const name = group ? tr('按' + group.name + '分组', 'Group by ' + group.name) :
      tr('选择分组字段', 'Choose a field');
    picker.title = name;
    label.append(icon('group'), node('span', '', name), icon('chevron', 14), picker);
    ctx.tools.append(label);
  }
  const text = tr('添加记录', 'Add record');
  const add = button(ctx, 'tool board-add', text, 'plus', () => ctx.editRecord());
  add.dataset.action = 'add-record';
  add.dataset.focus = 'board-add';
  add.append(node('span', '', text));
  ctx.tools.append(add);
}

function changeGroup(ctx, fieldId) {
  ctx.view.groupBy = fieldId;
  ctx.refresh('board-group');
}

function setupGroup(ctx, fields) {
  const {tr, icon} = ctx;
  const empty = node('div', 'board-setup');
  empty.append(icon('board', 26));
  if (fields.length) {
    empty.append(node('p', '', tr('选择一个单选字段，按选项分组展示记录。', 'Choose a single-select field to group records.')));
    const choose = node('select', 'board-choose');
    choose.setAttribute('aria-label', tr('选择分组字段', 'Choose a field'));
    choose.add(new Option(tr('选择分组字段', 'Choose a field'), ''));
    for (const field of fields) choose.add(new Option(field.name, field.id));
    choose.addEventListener('change', () => changeGroup(ctx, choose.value));
    empty.append(choose);
  } else {
    empty.append(node('p', '', tr('添加一个单选字段，按选项分组展示记录。',
      'Add a single-select field to group records by option.')));
    const add = button(ctx, 'secondary', tr('添加单选字段', 'Add single-select field'), 'plus', ctx.addField);
    add.dataset.action = 'add-field';
    add.append(add.title);
    empty.append(add);
  }
  ctx.content.append(empty);
}

function palette(field, primary, value) {
  const index = field.options.findIndex(option => option.id === value);
  if (index < 0) return 'var(--sub)';
  const tones = field === primary ? ['gold', 'blue', 'green'] : ['violet', 'teal', 'rose'];
  return 'var(--' + tones[index % tones.length] + ')';
}

function makeCard(ctx, row, column, title, fields, openMove) {
  const {tr, icon, display} = ctx;
  const item = node('div', 'board-item');
  item.dataset.row = row.id;
  const edit = button(ctx, 'board-card', tr('编辑「' + title + '」', 'Edit “' + title + '”'),
    null, () => ctx.editRecord(row));
  edit.dataset.focus = 'board-card-' + row.id;
  edit.append(node('span', 'board-title', title));
  const info = node('span', 'board-info');
  const other = fields.find(field => field.id !== ctx.view.groupBy && row.cells[field.id] != null);
  if (other) {
    const tag = node('span', 'board-tag', display(other, row.cells[other.id]));
    tag.style.setProperty('--chip', palette(other, fields[0], row.cells[other.id]));
    tag.title = other.name + tr('：', ': ') + tag.textContent;
    info.append(tag);
  }
  const date = ctx.data.fields.find(field => field.type === 'date' && row.cells[field.id]);
  const number = ctx.data.fields.find(field => field.type === 'number' && row.cells[field.id] != null);
  if (date) {
    const time = node('time', 'board-date');
    time.dateTime = row.cells[date.id];
    time.title = date.name + tr('：', ': ') + time.dateTime;
    time.append(icon('calendar', 13), time.dateTime.replaceAll('-', '.'));
    info.append(time);
  } else if (number) {
    const value = display(number, row.cells[number.id]);
    info.append(node('span', 'board-number', number.name + ' ' + value));
  }
  if (info.childElementCount) edit.append(info);
  const move = button(ctx, 'icon-btn board-move', tr('移动「' + title + '」', 'Move “' + title + '”'),
    'more', () => openMove(column, row));
  move.title = tr('移动记录', 'Move record');
  move.dataset.focus = 'board-move-' + row.id;
  item.append(edit, move);
  return item;
}

export function renderBoard(ctx) {
  const {data, view, tr, display, icon} = ctx;
  const fields = data.fields.filter(field => field.type === 'singleSelect');
  const group = fields.find(field => field.id === view.groupBy);
  tools(ctx, fields, group);
  if (!group) return setupGroup(ctx, fields);

  const primary = data.fields.find(field => field.id === data.primaryFieldId);
  const title = row => display(primary, row.cells[primary.id]) || tr('未命名记录', 'Untitled record');
  const rows = orderedRecords(ctx);
  const columns = [{id: null, name: tr('未分组', 'Ungrouped')}, ...group.options]
    .map(option => ({...option, rows: []}));
  const byId = new Map(columns.map(column => [column.id, column]));
  for (const row of rows) (byId.get(row.cells[group.id]) ?? columns[0]).rows.push(row);
  const move = (row, target, before) => moveRecord(ctx, rows, row, target, before);
  const openMove = (column, row) => moveDialog(ctx, columns, column, row, title, move);
  const root = node('div', 'table-board');
  root.dataset.scroll = 'board';
  const lanes = new Map();
  const cards = new Map();
  for (const [index, column] of columns.entries()) {
    // 移动菜单始终保留“未分组”，没有空值时不占一列。
    if (column.id === null && !column.rows.length && group.options.length) continue;
    const section = node('section', 'board-column');
    section.dataset.group = column.id ?? '';
    section.setAttribute('aria-label', column.name);
    section.style.setProperty('--tone', palette(group, fields[0], column.id));
    const header = node('div', 'board-header');
    const mark = !index ? 'circle' : group !== fields[0] ? 'tag' :
      ['circle', 'progress', 'done'][index - 1] || 'circle';
    const status = icon(mark, 15);
    if (!index) status.setAttribute('stroke-dasharray', '3 4');
    const name = node('h3', 'board-name', column.name);
    name.title = column.name;
    function addRecord() {
      return ctx.editRecord(null, column.id === null ? {} : {[group.id]: column.id});
    }
    const label = tr('在「' + column.name + '」添加记录', 'Add record to “' + column.name + '”');
    const add = button(ctx, 'icon-btn board-plus', label, 'plus', addRecord);
    add.dataset.focus = 'board-plus-' + (column.id ?? '');
    header.append(status, name, node('span', 'board-count', String(column.rows.length)), add);
    const lane = node('div', 'board-lane');
    lane.dataset.scroll = 'board-lane-' + group.id + '-' + (column.id ?? '');
    lanes.set(lane, column);
    for (const row of column.rows) {
      const item = makeCard(ctx, row, column, title(row), fields, openMove);
      cards.set(item, row);
      lane.append(item);
    }
    if (!column.rows.length) {
      const quick = button(ctx, 'board-quick', label, 'plus', addRecord);
      quick.append(tr('添加记录', 'Add record'));
      lane.append(quick);
    }
    section.append(header, lane);
    root.append(section);
  }
  ctx.content.append(root);
  return enableDrag(ctx, root, lanes, cards, move);
}

// 沿用项目看板的指针捕获、落点占位和边缘滚动。列内只计算真实卡片的位置。
function enableDrag({tr, icon, report}, root, lanes, cards, drop) {
  let handle, pointerId, source, lane, slot, hint, frame, ghost;
  let offsetX, offsetY, x, y;
  let suppressClick = false;

  function resetTarget() {
    lane?.classList.remove('is-target');
    slot?.remove();
    lane = null;
    cancelAnimationFrame(frame);
  }

  function finish() {
    resetTarget();
    ghost?.remove();
    ghost = slot = hint = null;
    root.classList.remove('dragging');
    source?.classList.remove('is-dragging');
    if (handle?.hasPointerCapture(pointerId)) handle.releasePointerCapture(pointerId);
    document.removeEventListener('keydown', onKeyDown, true);
    window.removeEventListener('blur', finish);
    handle = pointerId = source = null;
  }

  function onKeyDown(event) {
    if (event.isComposing || event.keyCode === 229 || event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    finish();
  }

  function insertionPoint(target, pointerY) {
    for (const item of target.children) {
      if (item === source || !cards.has(item)) continue;
      const rect = item.getBoundingClientRect();
      if (pointerY < rect.top + rect.height / 2) return item;
    }
    return null;
  }

  function laneAt(px, py) {
    const hit = document.elementFromPoint(px, py);
    const target = hit?.closest('.board-column')?.querySelector('.board-lane');
    return lanes.has(target) ? target : null;
  }

  function originalPosition(target, before) {
    return source.parentElement === target && source.nextElementSibling === before;
  }

  function showSlot(target) {
    if (target !== lane) {
      resetTarget();
      lane = target;
      if (!lane) return;
      lane.classList.add('is-target');
      slot.replaceChildren();
      if (!lane.querySelector('.board-item')) slot.append(hint);
    }
    if (!lane) return;
    const next = insertionPoint(lane, y);
    if (originalPosition(lane, next)) {
      slot.remove();
    } else if (!slot.parentElement || slot.nextElementSibling !== next) {
      lane.insertBefore(slot, next);
    }
    // 浮动卡片遮住空列提示时，仍保留虚线与浅色底。
    if (hint.parentElement) {
      const label = hint.getBoundingClientRect();
      const card = ghost.getBoundingClientRect();
      hint.classList.toggle('covered', card.left < label.right && card.right > label.left &&
        card.top < label.bottom && card.bottom > label.top);
    }
  }

  function preview() {
    ghost.style.transform = 'translate3d(' + (x - offsetX) + 'px,' + (y - offsetY) + 'px,0)';
    showSlot(laneAt(x, y));
    const boardRect = root.getBoundingClientRect();
    if (x < boardRect.left || x >= boardRect.right || y < boardRect.top || y >= boardRect.bottom) return;
    const dx = edgeSpeed(x, boardRect.left, boardRect.right);
    const laneRect = lane?.getBoundingClientRect();
    const dy = laneRect ? edgeSpeed(y, laneRect.top, laneRect.bottom) : 0;
    if (!dx && !dy) return;
    frame = requestAnimationFrame(() => {
      const left = root.scrollLeft, top = lane?.scrollTop;
      if (dx) root.scrollLeft += dx;
      if (dy) lane.scrollTop += dy;
      if (left !== root.scrollLeft || top !== lane?.scrollTop) preview();
    });
  }

  // 触屏保留原生滚动，可通过移动按钮指定列和位置。
  root.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0 || handle) return;
    suppressClick = false;
    const edit = event.target.closest('.board-card');
    if (!edit || event.pointerType === 'touch' || root.closest('[inert]')) return;
    handle = edit;
    pointerId = event.pointerId;
    x = event.clientX;
    y = event.clientY;
    handle.setPointerCapture(pointerId);
    document.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('blur', finish);
  });
  root.addEventListener('pointermove', event => {
    if (event.pointerId !== pointerId) return;
    if (!source) {
      if (Math.hypot(event.clientX - x, event.clientY - y) < 5) return;
      source = handle.closest('.board-item');
      const rect = source.getBoundingClientRect();
      offsetX = x - rect.left;
      offsetY = y - rect.top;
      ghost = source.cloneNode(true);
      ghost.querySelector('.board-move').remove();
      ghost.className = 'drag-preview';
      ghost.style.width = rect.width + 'px';
      ghost.inert = true;
      ghost.setAttribute('aria-hidden', 'true');
      document.body.append(ghost);
      slot = node('div', 'drop-slot');
      slot.style.height = rect.height + 'px';
      slot.setAttribute('aria-hidden', 'true');
      hint = node('span', '', tr('松开放置', 'Drop here'));
      hint.prepend(icon('drop', 17));
      root.classList.add('dragging');
      source.classList.add('is-dragging');
      suppressClick = true;
    }
    x = event.clientX;
    y = event.clientY;
    cancelAnimationFrame(frame);
    preview();
  });
  function cancel(event) {
    if (event.pointerId === pointerId) finish();
  }
  root.addEventListener('lostpointercapture', cancel);
  root.addEventListener('pointercancel', cancel);
  root.addEventListener('click', event => {
    if (suppressClick && event.detail) event.stopPropagation();
  }, true);
  root.addEventListener('pointerup', event => {
    if (event.pointerId !== pointerId) return;
    const target = laneAt(event.clientX, event.clientY);
    if (!source || !target || root.closest('[inert]')) return finish();
    const before = insertionPoint(target, event.clientY);
    const card = cards.get(source);
    const column = lanes.get(target);
    const unchanged = originalPosition(target, before);
    finish();
    if (!unchanged) Promise.resolve().then(() => drop(card, column, cards.get(before))).catch(report);
  });
  return finish;
}

function edgeSpeed(value, start, end) {
  const edge = Math.min(36, (end - start) / 4);
  if (value < start + edge) return -8;
  if (value > end - edge) return 8;
  return 0;
}
