function visibleRecords(data, view, display) {
  const { filter, sort } = view;
  const rows = data.records.filter(row =>
    !filter || (row.cells[filter.fieldId] ?? null) === filter.equals
  );
  const field = data.fields.find(item => item.id === sort?.fieldId);
  if (!field) return rows;

  const collator = new Intl.Collator(document.documentElement.lang || undefined);
  const direction = sort.direction === 'desc' ? -1 : 1;
  return rows.sort((left, right) => {
    const a = left.cells[field.id];
    const b = right.cells[field.id];
    // Both directions keep empty cells at the bottom.
    if (a == null || b == null) return Number(a == null) - Number(b == null);
    if (field.type === 'number' || field.type === 'checkbox') return direction * (a - b);
    return direction * collator.compare(display(field, a), display(field, b));
  });
}

function removeField(data, field) {
  if (field.id === data.primaryFieldId) return;
  data.fields = data.fields.filter(item => item.id !== field.id);
  for (const row of data.records) delete row.cells[field.id];
  for (const view of data.views) {
    if (view.filter?.fieldId === field.id) view.filter = null;
    if (view.sort?.fieldId === field.id) view.sort = null;
    if (view.groupBy === field.id) view.groupBy = null;
  }
}

function updateOptions(data, field, options) {
  const retained = new Set(options.map(option => option.id));
  for (const row of data.records) {
    if (!retained.has(row.cells[field.id])) delete row.cells[field.id];
  }
  for (const view of data.views) {
    const filter = view.filter;
    if (filter?.fieldId === field.id && filter.equals != null && !retained.has(filter.equals)) {
      view.filter = null;
    }
  }
  field.options = options;
}

function node(tag, cls, caption) {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (caption != null) el.textContent = caption;
  return el;
}

function button(label, cls, ...contents) {
  const el = node('button', cls);
  el.type = 'button';
  el.title = label;
  el.setAttribute('aria-label', label);
  el.append(...contents);
  return el;
}

function select(options, selected) {
  const input = node('select');
  for (const [id, text] of options) input.add(new Option(text, id));
  if (selected != null) input.value = selected;
  return input;
}

function labeled(text, input) {
  const label = node('label');
  label.append(node('span', '', text), input);
  return label;
}

function inputFor(type, value) {
  const input = node('input');
  input.type = type;
  if (type === 'number') input.step = 'any';
  if (type === 'date') {
    input.min = '0001-01-01';
    input.max = '9999-12-31';
  }
  input.value = value ?? '';
  return input;
}

function readValue(field, input) {
  const value = input.value.trim();
  if (!value) return null;
  if (field.type === 'checkbox') return value === 'true';
  return field.type === 'number' ? input.valueAsNumber : value;
}

function fieldTypes(tr) {
  return [
    ['text', tr('文本', 'Text')],
    ['number', tr('数字', 'Number')],
    ['date', tr('日期', 'Date')],
    ['singleSelect', tr('单选', 'Single select')],
    ['checkbox', tr('复选框', 'Checkbox')]
  ];
}

// Each panel owns its listeners. Native modality keeps Tab inside, even in a short window.
function panel(ctx, title, anchor) {
  const { tr } = ctx;
  const dialog = node('dialog', 'g-panel' + (anchor ? ' g-pop' : ''));
  dialog.setAttribute('aria-label', title);
  const form = node('div', 'g-form');
  const body = node('div', 'g-body');
  const actions = node('div', 'g-actions');
  form.append(node('h2', '', title), body, actions);
  dialog.append(form);
  ctx.content.append(dialog);

  function place() {
    if (!anchor || !dialog.open) return;
    const rect = anchor.getBoundingClientRect();
    const margin = 6;
    const maxLeft = window.innerWidth - dialog.offsetWidth - margin;
    const maxTop = window.innerHeight - dialog.offsetHeight - margin;
    dialog.style.left = Math.max(margin, Math.min(rect.left, maxLeft)) + 'px';
    const above = rect.top - dialog.offsetHeight - margin;
    const below = rect.bottom + margin;
    dialog.style.top = Math.max(margin, below > maxTop && above >= margin ? above : Math.min(below, maxTop)) + 'px';
  }

  function close() {
    dialog.close();
    dialog.remove();
  }
  let outside = false;
  dialog.onpointerdown = event => { outside = event.target === dialog; };
  dialog.onclick = event => {
    if (outside && event.target === dialog) close();
  };
  dialog.onclose = () => dialog.remove();
  let composing = false;
  dialog.oncompositionstart = () => { composing = true; };
  dialog.oncompositionend = () => { composing = false; };
  dialog.onkeydown = event => {
    event.stopPropagation();
    if (event.isComposing || event.keyCode === 229 || composing) {
      if (event.key === 'Escape') event.preventDefault();
      return;
    }
    if (event.key === 'Enter' && event.target.tagName === 'INPUT') {
      event.preventDefault();
      if (!event.repeat) actions.querySelector('.primary')?.click();
    }
  };
  function show(input) {
    if (input) input.autofocus = true;
    dialog.showModal();
    place();
    if (anchor) {
      const observer = new ResizeObserver(place);
      observer.observe(dialog);
      window.addEventListener('resize', place);
      dialog.addEventListener('close', () => {
        observer.disconnect();
        window.removeEventListener('resize', place);
      }, { once: true });
    }
  }
  function submit(text, save) {
    const cancel = button(tr('取消', 'Cancel'), 'secondary', tr('取消', 'Cancel'));
    cancel.onclick = close;
    const ok = button(text, 'primary', text);
    actions.append(cancel, ok);
    ok.onclick = () => {
      for (const input of body.querySelectorAll('input, select')) {
        if (!input.reportValidity()) return;
      }
      save();
    };
  }
  return { dialog, body, actions, show, submit, close };
}

export function addField(ctx, type = 'text') {
  configure(ctx, null, type);
}

function configure(ctx, field, type = field?.type) {
  const { tr, data, icon } = ctx;
  if (!field && data.fields.length >= 24) {
    ctx.report(tr('最多可添加 24 个字段', 'Maximum 24 fields'));
    return;
  }
  const dialog = panel(ctx, field ? tr('字段设置', 'Field settings') : tr('添加字段', 'Add field'));
  const name = inputFor('text', field?.name);
  name.required = true;
  name.oninput = () => name.setCustomValidity('');
  const kind = select(fieldTypes(tr), type);
  kind.disabled = !!field;
  const choices = node('div', 'g-options');
  const list = node('div', 'g-option-list');
  const add = button(tr('添加选项', 'Add choice'), 'tool', icon('plus'), tr('添加选项', 'Add choice'));
  choices.append(node('span', '', tr('单选选项', 'Choices')), list, add);
  dialog.body.append(labeled(tr('字段名', 'Field name'), name), labeled(tr('类型', 'Type'), kind), choices);

  const edits = new Map();
  function addOption(option) {
    const line = node('div', 'g-option-row');
    const input = inputFor('text', option?.name);
    input.setAttribute('aria-label', tr('选项名称', 'Choice name'));
    input.oninput = () => {
      for (const choice of edits.keys()) choice.setCustomValidity('');
    };
    const remove = button(tr('移除选项', 'Remove choice'), 'icon-btn', icon('close'));
    remove.onclick = () => {
      edits.delete(input);
      for (const choice of edits.keys()) choice.setCustomValidity('');
      line.remove();
      add.focus();
    };
    edits.set(input, option);
    line.append(input, remove);
    list.append(line);
    return input;
  }
  for (const option of field?.options || []) addOption(option);
  add.onclick = () => addOption().focus();
  kind.onchange = () => {
    choices.hidden = kind.value !== 'singleSelect';
    for (const input of edits.keys()) input.disabled = choices.hidden;
    if (!choices.hidden && !edits.size) addOption();
  };
  kind.onchange();

  if (field && field.id !== data.primaryFieldId) {
    const label = tr('删除字段', 'Delete field');
    const remove = button(label, 'g-danger g-start', icon('trash', 14), label);
    remove.onclick = async () => {
      const message = tr('将移除「' + field.name + '」及其所有值。', 'Remove “' + field.name + '” and all its values?');
      if (!await ctx.confirm(tr('删除字段？', 'Delete field?'), message, tr('删除', 'Delete'))) return;
      dialog.close();
      removeField(data, field);
      ctx.refresh('add-field');
      ctx.content.querySelector('[data-action="add-field"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    };
    dialog.actions.append(remove);
  }

  dialog.submit(tr('确定', 'OK'), async () => {
    const title = name.value.trim();
    if (!title || data.fields.some(item => item !== field && item.name === title)) {
      name.setCustomValidity(!title ? tr('请输入字段名', 'Enter a field name') : tr('字段名已存在', 'Field name in use'));
      name.reportValidity();
      return;
    }
    const options = [];
    if (kind.value === 'singleSelect') {
      for (const [input, original] of edits) {
        const label = input.value.trim();
        if (!label) continue;
        if (options.some(item => item.name === label)) {
          input.setCustomValidity(tr('选项名已存在', 'Choice name in use'));
          input.reportValidity();
          return;
        }
        options.push(original ? { ...original, name: label } : { id: ctx.id(), name: label });
      }
      if (!options.length) {
        const first = edits.keys().next().value || addOption();
        first.setCustomValidity(tr('请至少填写一个选项', 'Enter at least one choice'));
        first.reportValidity();
        return;
      }
      const retained = new Set(options.map(item => item.id));
      const affected = data.records.filter(row => field && row.cells[field.id] != null && !retained.has(row.cells[field.id]));
      if (affected.length && !await ctx.confirm(tr('移除选项？', 'Remove choices?'),
        tr('将清空 ' + affected.length + ' 条记录中的对应值。', 'This clears the value in ' + affected.length + ' records.'),
        tr('移除', 'Remove'))) return;
    }
    dialog.close();
    const target = field || { id: ctx.id(), type: kind.value };
    target.name = title;
    if (!field) data.fields.push(target);
    if (target.type === 'singleSelect') {
      updateOptions(data, target, options);
      const board = data.views.find(view => view.kind === 'kanban');
      if (!field && board && !board.groupBy) board.groupBy = target.id;
    }
    ctx.refresh('field-' + target.id);
    const heading = [...ctx.content.querySelectorAll('.g-header')].find(el => el.dataset.focus === 'field-' + target.id);
    heading?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  });
  dialog.show(name);
  name.select();
}

function criteria(ctx, trigger, key) {
  const { data, view, tr } = ctx;
  const sorting = key === 'sort';
  const active = view[key];
  const menu = panel(ctx, sorting ? tr('排序', 'Sort') : tr('筛选', 'Filter'), trigger);
  const preferred = data.fields.find(f => f.type === (sorting ? 'date' : 'singleSelect'));
  const field = select(data.fields.map(f => [f.id, f.name]), active?.fieldId ?? preferred?.id);
  const target = node('div');
  menu.body.append(labeled(sorting ? tr('排序字段', 'Sort by') : tr('筛选字段', 'Filter by'), field), target);
  let current, input;
  field.onchange = () => {
    current = data.fields.find(f => f.id === field.value);
    const prior = active?.fieldId === current.id;
    if (sorting) {
      input = select([['asc', tr('升序', 'Ascending')], ['desc', tr('降序', 'Descending')]], active?.direction);
    } else if (current.type === 'checkbox' || current.type === 'singleSelect') {
      const choices = current.type === 'checkbox'
        ? [['true', tr('已勾选', 'Checked')], ['false', tr('未勾选', 'Unchecked')]]
        : current.options.map(option => [option.id, option.name]);
      choices.push(['', tr('未填写', 'Empty')]);
      input = select(choices, prior ? String(active.equals ?? '') : null);
    } else {
      input = inputFor(current.type, prior ? active.equals : '');
      input.placeholder = tr('留空匹配未填写', 'Leave blank for empty cells');
    }
    target.replaceChildren(labeled(sorting ? tr('顺序', 'Order') : tr('等于', 'Equals'), input));
  };
  field.onchange();
  function apply(rule) {
    menu.close();
    view[key] = rule;
    ctx.refresh(key);
  }
  if (active) {
    const clear = button(tr('清除', 'Clear'), 'tool g-start', tr('清除', 'Clear'));
    clear.onclick = () => apply(null);
    menu.actions.append(clear);
  }
  menu.submit(tr('应用', 'Apply'), () => apply(sorting
    ? { fieldId: field.value, direction: input.value }
    : { fieldId: field.value, equals: readValue(current, input) }));
  menu.show(field);
}

function choice(ctx, field, value, status) {
  const index = field.options.findIndex(option => option.id === value);
  if (index < 0) return node('span', 'g-empty', '—');
  const tones = status ? ['gold', 'blue', 'green'] : ['violet', 'teal', 'rose', 'gold', 'blue'];
  const item = node('span', status ? 'g-pill' : 'g-choice');
  item.style.setProperty('--g-tone', 'var(--' + tones[index % tones.length] + ')');
  const glyph = status ? ctx.icon(['circle', 'progress', 'done'][index] || 'circle', 13) : node('span', 'g-dot');
  item.append(glyph, node('span', 'g-cut', field.options[index].name));
  return item;
}

function pickChoice(ctx, target, field, value, status, set) {
  const menu = panel(ctx, field.name, target);
  menu.dialog.classList.add('g-picker');
  let selected;
  for (const option of [...field.options, { id: null, name: ctx.tr('清空', 'Clear') }]) {
    const caption = option.id == null ? option.name : choice(ctx, field, option.id, status);
    const item = button(option.name, 'g-item', caption);
    if (option.id === value) {
      selected = item;
      item.append(ctx.icon('check', 14));
    }
    item.onclick = () => {
      menu.close();
      set(option.id);
    };
    menu.body.append(item);
  }
  menu.body.onkeydown = event => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    const items = menu.body.children;
    const index = Array.prototype.indexOf.call(items, event.target);
    items[(index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length].focus();
  };
  menu.show(selected);
}

function pickDate(ctx, target, field, value, set) {
  const { tr } = ctx;
  const menu = panel(ctx, field.name, target);
  const date = inputFor('date', value);
  date.setAttribute('aria-label', field.name);
  menu.body.append(date);
  function apply(next) {
    menu.close();
    set(next);
  }
  const clear = button(tr('清空', 'Clear'), 'g-start tool', tr('清空', 'Clear'));
  clear.onclick = () => apply(null);
  menu.actions.append(clear);
  menu.submit(tr('确定', 'OK'), () => apply(date.value || null));
  menu.show(date);
}

function paint(ctx, target, field, value, status) {
  const { tr } = ctx;
  let text = ctx.display(field, value);
  if (field.type === 'checkbox' && value != null) text = value ? tr('已勾选', 'Checked') : tr('未勾选', 'Unchecked');
  target.title = field.name + ' · ' + (text || tr('未填写', 'Empty'));
  target.setAttribute('aria-label', target.title);
  if (value == null) {
    target.replaceChildren(node('span', 'g-empty', '—'));
  } else if (field.type === 'singleSelect') {
    target.replaceChildren(choice(ctx, field, value, status));
  } else if (field.type === 'checkbox') {
    const box = node('span', value ? 'g-check g-done' : 'g-check');
    if (value) box.append(ctx.icon('check', 11));
    target.replaceChildren(box);
  } else {
    if (field.type === 'number') {
      text = value.toLocaleString(document.documentElement.lang || undefined, { maximumSignificantDigits: 17 });
    }
    target.replaceChildren(node('span', 'g-cut', text));
  }
}

function cellKey(row, field) {
  return JSON.stringify(['cell', row.id, field.id]);
}

function gridEditor(ctx, table) {
  const { data, view, tr } = ctx;
  const status = data.fields.find(field => field.type === 'singleSelect');
  let finish;
  let pendingSort = false;
  let pressing = false;
  let timer;
  const controller = new AbortController();
  const options = { capture: true, signal: controller.signal };

  // A pointer press blurs the old editor before the next button gets its click.
  // Update its value in place, then apply any new row order after the click.
  function reorder() {
    if (!pendingSort || pressing || finish || !table.isConnected || ctx.content.querySelector('dialog[open]')) return;
    ctx.refresh(document.activeElement?.dataset.focus);
  }
  function release() {
    pressing = false;
    if (pendingSort) timer = setTimeout(reorder, 0);
  }
  document.addEventListener('pointerdown', () => { pressing = true; }, options);
  document.addEventListener('pointerup', release, options);
  document.addEventListener('pointercancel', release, options);
  ctx.content.addEventListener('close', reorder, options);
  ctx.flush = () => !finish || finish('blur');

  function start(target, field, value, commit, initial) {
    const input = inputFor(field.type, initial ?? value);
    input.className = 'g-inline';
    input.setAttribute('aria-label', field.name);
    const required = field.id === data.primaryFieldId && !!value?.trim();
    if (required) input.required = true;
    target.parentElement.append(input);
    let composing = false;
    input.oncompositionstart = () => { composing = true; };
    input.oncompositionend = () => { composing = false; };
    function end(mode) {
      if (finish !== end) return true;
      if (mode !== 'cancel' && composing) return false;
      if (required && !input.value.trim()) input.setCustomValidity(tr('请填写', 'Enter ') + field.name);
      else input.setCustomValidity('');
      if (mode !== 'cancel' && !input.validity.valid) {
        if (mode !== 'blur') {
          input.reportValidity();
          return false;
        }
        ctx.report(required ? tr('主字段不能为空，已恢复原值', 'Primary field required. Restored the previous value.')
          : tr('数字格式无效，已恢复原值', 'Invalid number. Restored the previous value.'));
        mode = 'discard';
      }
      finish = null;
      const next = readValue(field, input);
      input.remove();
      if (mode === 'commit' || mode === 'cancel') target.focus({ preventScroll: true });
      if ((mode === 'commit' || mode === 'blur') && next !== value) {
        commit(next, mode === 'blur');
      }
      if (pendingSort && !pressing) timer = setTimeout(reorder, 0);
      return true;
    }
    finish = end;
    input.onkeydown = event => {
      event.stopPropagation();
      if (event.isComposing || event.keyCode === 229 || composing) return;
      if (event.key === 'Enter' || event.key === 'Escape') {
        event.preventDefault();
        end(event.key === 'Escape' ? 'cancel' : 'commit');
      }
    };
    input.onblur = () => {
      if (composing) input.addEventListener('compositionend', () => end('blur'), { once: true });
      else end('blur');
    };
    input.focus();
    if (initial == null) input.select();
  }

  function cell(row, field, rowIndex, fieldIndex) {
    const td = node('td', 'g-' + field.type);
    if (field.id === data.primaryFieldId) td.classList.add('g-main');
    const target = node('button', 'g-cell');
    target.type = 'button';
    target.dataset.focus = cellKey(row, field);
    target.dataset.row = row.id;
    target.dataset.field = field.id;
    const isStatus = status === field;
    const current = () => row.cells[field.id] ?? null;
    function set(value, blur = false) {
      if (value === current()) return;
      if (value == null) delete row.cells[field.id];
      else row.cells[field.id] = value;
      if (!blur) {
        ctx.refresh(target.dataset.focus);
        return;
      }
      paint(ctx, target, field, value, isStatus);
      ctx.changed();
      if (view.sort?.fieldId === field.id || view.filter?.fieldId === field.id) pendingSort = true;
    }
    target.onclick = () => {
      if (!ctx.flush()) return;
      switch (field.type) {
        case 'singleSelect': return pickChoice(ctx, target, field, current(), isStatus, set);
        case 'checkbox': return set(!current());
        case 'date': return pickDate(ctx, target, field, current(), set);
        default: start(target, field, current(), set);
      }
    };
    target.onkeydown = event => {
      if (event.isComposing || event.keyCode === 229 || event.altKey || event.ctrlKey || event.metaKey) return;
      const { key } = event;
      if (key.startsWith('Arrow')) {
        const dy = Number(key === 'ArrowDown') - Number(key === 'ArrowUp');
        const dx = Number(key === 'ArrowRight') - Number(key === 'ArrowLeft');
        const adjacent = table.tBodies[0].rows[rowIndex + dy]?.cells[fieldIndex + dx + 1]?.querySelector('.g-cell');
        event.preventDefault();
        adjacent?.focus();
      } else if (key === 'Delete' || key === 'Backspace') {
        event.preventDefault();
        if (field.id === data.primaryFieldId) start(target, field, current(), set, '');
        else set(null);
      } else if (key === 'F2') {
        event.preventDefault();
        target.click();
      } else if (key.length === 1 && key !== ' ' && ctx.flush() &&
        (field.type === 'text' || (field.type === 'number' && /[0-9]/.test(key)))) {
        event.preventDefault();
        start(target, field, current(), set, key);
      }
    };
    paint(ctx, target, field, current(), isStatus);
    td.append(target);
    return td;
  }
  function dispose() {
    controller.abort();
    clearTimeout(timer);
    if (finish) finish('cancel');
    delete ctx.flush;
  }
  return { cell, dispose };
}

function tools(ctx) {
  const { tr, view, icon } = ctx;
  const conditions = node('div', 'g-conditions');
  for (const [key, text] of [['filter', tr('筛选', 'Filter')], ['sort', tr('排序', 'Sort')]]) {
    const active = view[key];
    const rule = button(text, 'tool g-rule', icon(key), node('span', '', text));
    rule.dataset.action = rule.dataset.focus = key;
    rule.setAttribute('aria-pressed', String(!!active));
    rule.onclick = () => criteria(ctx, rule, key);
    if (active) {
      const field = ctx.data.fields.find(f => f.id === active.fieldId);
      let value;
      if (key === 'sort') value = active.direction === 'asc' ? tr('升序', 'Ascending') : tr('降序', 'Descending');
      else if (active.equals == null) value = tr('未填写', 'Empty');
      else if (field.type === 'checkbox') value = active.equals ? tr('已勾选', 'Checked') : tr('未勾选', 'Unchecked');
      else value = ctx.display(field, active.equals);
      const label = field.name + (key === 'filter' ? ' = ' : ' · ') + value;
      rule.title = text + ' · ' + label;
      rule.setAttribute('aria-description', rule.title);
      rule.classList.add('g-active');
      rule.append(node('span', 'g-indicator'));
      const clear = button(tr('清除', 'Clear ') + label, 'g-condition',
        icon(key, 13), node('span', 'g-cut', label), icon('close', 13));
      clear.dataset.action = 'clear-' + key;
      clear.onclick = () => {
        view[key] = null;
        ctx.refresh(key);
      };
      conditions.append(clear);
    }
    ctx.tools.append(rule);
  }
  if (conditions.childElementCount) ctx.content.append(conditions);
}

function header(ctx, table) {
  const { data, view, tr, icon } = ctx;
  const icons = { text: 'type', number: 'number', date: 'calendar', checkbox: 'checkbox', singleSelect: 'select' };
  const widths = { text: [10, 10], number: [6.5, 5.2], checkbox: [6.9, 6.4], date: [9.6, 8.2], singleSelect: [8.5, 7.2] };
  const cols = node('colgroup');
  let wide = 12.6, narrow = 11.5;
  function column(size, tight) {
    const col = node('col');
    if (size) {
      col.style.setProperty('--g-wide', size + 'em');
      col.style.setProperty('--g-small', tight + 'em');
      wide += size;
      narrow += tight;
    } else col.className = 'g-title-col';
    cols.append(col);
  }
  column(3, 2.6);
  const head = node('thead');
  const line = node('tr');
  const order = node('th', '', '#');
  order.setAttribute('aria-label', tr('行号', 'Row number'));
  line.append(order);
  const status = data.fields.find(f => f.type === 'singleSelect');
  for (const field of data.fields) {
    const sorted = view.sort?.fieldId === field.id;
    if (field.id === data.primaryFieldId) column();
    else {
      const [size, tight] = widths[field.type];
      column(sorted ? Math.max(size, 8.1) : size, sorted ? Math.max(tight, 7) : tight);
    }
    const th = node('th', 'g-' + field.type);
    th.scope = 'col';
    const glyph = field.type === 'singleSelect' && field !== status ? 'tag' : icons[field.type];
    const settings = button(tr('设置字段', 'Configure field') + ' · ' + field.name, 'g-header',
      icon(glyph, 14), node('span', 'g-cut', field.name));
    settings.dataset.focus = 'field-' + field.id;
    settings.onclick = () => configure(ctx, field);
    if (sorted) {
      const up = view.sort.direction === 'asc';
      th.setAttribute('aria-sort', up ? 'ascending' : 'descending');
      settings.append(icon(up ? 'up' : 'down', 13));
    }
    th.append(settings);
    line.append(th);
  }
  const right = node('th');
  const add = button(tr('添加字段', 'Add field'), 'g-header g-extra', icon('plus'));
  add.dataset.action = add.dataset.focus = 'add-field';
  add.onclick = () => addField(ctx);
  right.append(add);
  line.append(right);
  column(3, 2.6);
  head.append(line);
  table.append(cols, head);
  table.style.setProperty('--g-width', wide + 'em');
  table.style.setProperty('--g-compact', narrow + 'em');
}

export function renderGrid(ctx) {
  const { data, view, tr, icon } = ctx;
  tools(ctx);
  const rows = visibleRecords(data, view, ctx.display);
  const box = node('div', 'g-grid');
  const scroll = node('div', 'g-scroll');
  scroll.dataset.scroll = 'grid';
  const table = node('table', 'g-sheet');
  table.setAttribute('aria-label', data.title);
  header(ctx, table);
  const body = node('tbody');
  const editor = gridEditor(ctx, table);
  rows.forEach((row, index) => {
    const line = node('tr');
    line.dataset.row = row.id;
    const indexCell = node('td');
    const name = row.cells[data.primaryFieldId] || tr('未命名', 'Untitled');
    const expand = button(tr('编辑记录', 'Edit record') + ' · ' + name, 'g-index',
      node('span', '', String(index + 1)), icon('expand', 14));
    expand.dataset.focus = 'record-' + row.id;
    expand.onclick = () => ctx.editRecord(row);
    indexCell.append(expand);
    line.append(indexCell);
    data.fields.forEach((field, i) => line.append(editor.cell(row, field, index, i)));
    line.append(node('td'));
    body.append(line);
  });
  table.append(body);
  scroll.append(table);
  box.append(scroll);
  if (!rows.length) {
    const blank = node('div', 'g-blank');
    blank.append(icon(view.filter ? 'filter' : 'table', 26),
      node('span', '', view.filter ? tr('没有符合条件的记录', 'No matching records') : tr('还没有记录', 'No records yet')));
    if (view.filter) {
      const clear = button(tr('清除筛选', 'Clear filter'), 'secondary', tr('清除筛选', 'Clear filter'));
      clear.onclick = () => { view.filter = null; ctx.refresh('filter'); };
      blank.append(clear);
    }
    box.append(blank);
  }
  const foot = node('div', 'g-footer');
  const label = tr('添加记录', 'Add record');
  const add = button(label, 'tool', icon('plus'), label);
  add.dataset.action = add.dataset.focus = 'add-record';
  const filter = view.filter;
  add.onclick = () => ctx.editRecord(null, filter?.equals != null ? { [filter.fieldId]: filter.equals } : {});
  const total = data.records.length;
  const count = filter ? rows.length + ' / ' + total : total;
  foot.append(add, node('span', '', tr(count + ' 条记录', count + (total === 1 ? ' record' : ' records'))));
  box.append(foot);
  ctx.content.append(box);
  return editor.dispose;
}
