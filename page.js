import { addField, renderGrid } from './grid.js';
import { renderBoard } from './board.js';
import { createTable, validate, prepareCommit, display, MAX_RECORDS } from './model.js';
import { tr, node, button, dialog, confirm, labeled, requireName, cellInput, cellValue } from './ui.js';
import { icon } from './icons.js';

const app = document.getElementById('app');
const toolbar = node('header');
const tools = node('div');
const content = node('main');
const notice = node('div');
const titleText = node('span', 'table-title');
const mark = node('span', 'draft-mark');
const tabs = node('div', 'views');
const name = button('', 'table', 'tool table-name', rename);
const save = button('', 'check', 'primary', commit);

toolbar.id = 'toolbar';
tools.id = 'tools';
content.id = 'content';
notice.id = 'notice';
notice.setAttribute('role', 'alert');
name.dataset.action = 'rename';
name.replaceChildren(icon('table', 17), titleText, mark, icon('chevron', 13));
tabs.setAttribute('role', 'group');
save.dataset.action = 'save';

let data, ctx, cleanup, original, pending;
let mode = 'grid';
let saving = false;
let language;
const positions = new Map();

function id() {
  // ID 也要计入正文块大小。用短随机串并显式排除旧记录和选项。
  const used = new Set([
    ...data.records.map(r => r.id),
    ...data.fields.flatMap(f => [f.id, ...(f.type === 'singleSelect' ? f.options.map(o => o.id) : [])]),
  ]);
  let key;
  do {
    const random = crypto.getRandomValues(new Uint8Array(8));
    key = Array.from(random, byte => byte.toString(16).padStart(2, '0')).join('');
  } while (used.has(key));
  return key;
}

function report(message, retry) {
  notice.setAttribute('role', 'alert');
  const line = node('span', '', message instanceof Error ? message.message : String(message));
  notice.replaceChildren(icon('alert'), line);
  if (retry) notice.append(button(tr('重试', 'Retry'), 'refresh', 'secondary', retry));
  else notice.append(button(tr('关闭提示', 'Dismiss'), 'close', 'icon-btn', () => notice.replaceChildren()));
}

function changed() {
  titleText.textContent = data.title;
  name.title = tr('重命名「' + data.title + '」', 'Rename “' + data.title + '”');
  name.setAttribute('aria-label', name.title);
  mark.hidden = JSON.stringify(data) === original;
  mark.title = tr('有更改尚未保存到笔记', 'Unsaved changes');
  mark.setAttribute('aria-label', mark.title);
  notice.replaceChildren();
}

function rename() {
  if (ctx.flush?.() === false) return;
  const input = node('input');
  input.value = data.title;
  const limit = Math.max(80, data.title.length);
  const box = dialog(tr('修改表名', 'Rename table'), tr('确定', 'OK'), () => {
    const value = requireName(input, tr('请输入表名', 'Enter a table name'));
    if (!value) return false;
    if (value.length > limit) {
      input.focus();
      throw Error(tr('表名最多 ' + limit + ' 个字符', 'Table names support up to ' + limit + ' characters.'));
    }
    data.title = value;
    changed();
  }, { compact: true });
  box.content.append(labeled(tr('表名', 'Table name'), input, true));
  box.show();
  input.select();
}

async function editRecord(row = null, initialCells = {}) {
  if (ctx.flush?.() === false) return;
  if (!row && data.records.length >= MAX_RECORDS) {
    report(tr('最多可添加 300 条记录。', 'Maximum 300 records.'));
    return;
  }
  const focus = document.activeElement?.closest('[data-focus]')?.dataset.focus;
  const fields = new Map();
  const source = row?.cells ?? initialCells;
  const box = dialog(
    row ? tr('编辑记录', 'Edit record') : tr('添加记录', 'Add record'),
    row ? tr('确定', 'OK') : tr('添加', 'Add'),
    () => {
      const cells = { ...source };
      for (const [field, control] of fields) {
        if (field.id === data.primaryFieldId && (!row || source[field.id]?.trim())) {
          if (!requireName(control, tr('请填写', 'Enter ') + field.name)) return false;
        }
        const value = cellValue(field, control);
        if (value === (source[field.id] ?? null)) continue;
        if (value == null) delete cells[field.id];
        else cells[field.id] = value;
      }
      if (row) row.cells = cells;
      else data.records.push({ id: id(), cells });
      box.panel.close();
      refresh(focus);
    },
  );
  const primary = data.fields.find(field => field.id === data.primaryFieldId);
  for (const field of [primary, ...data.fields.filter(f => f !== primary)]) {
    const control = cellInput(field, source[field.id]);
    control.dataset.field = field.id;
    if (field === primary) {
      control.placeholder = tr('填写', 'Enter ') + field.name;
      control.setAttribute('aria-required', String(!row || !!source[field.id]?.trim()));
    }
    fields.set(field, control);
    box.content.append(labeled(field.name, control, field === primary || control.localName === 'textarea'));
  }
  if (row) {
    const remove = button(tr('删除记录', 'Delete record'), 'trash', 'tool entry-delete', async () => {
      const label = row.cells[data.primaryFieldId] || tr('未命名记录', 'Untitled record');
      if (!await confirm(tr('删除记录？', 'Delete record?'),
        tr('将删除「' + label + '」及其所有字段值。', 'Delete “' + label + '” and all its values?'))) return;
      data.records = data.records.filter(record => record !== row);
      const board = data.views.find(view => view.kind === 'kanban');
      if (board.order) board.order = board.order.filter(key => key !== row.id);
      box.panel.close();
      refresh(mode);
    });
    remove.dataset.action = 'delete-record';
    box.actions.prepend(remove);
  }
  box.show();
}

function createTabs() {
  for (const [key, symbol] of [['grid', 'grid'], ['kanban', 'board']]) {
    const tab = button('', symbol, 'tool', () => {
      if (mode === key || ctx.flush?.() === false) return;
      mode = key;
      refresh(mode);
    });
    tab.dataset.action = key === 'kanban' ? 'board' : key;
    tab.dataset.focus = key;
    tabs.append(tab);
  }
}

function updateLabels() {
  const next = document.documentElement.lang;
  if (next === language) return;
  language = next;
  tabs.setAttribute('aria-label', tr('视图', 'Views'));
  tabs.firstElementChild.lastElementChild.textContent = tr('表格', 'Grid');
  tabs.lastElementChild.lastElementChild.textContent = tr('看板视图', 'Board view');
  if (!saving) save.lastElementChild.textContent = tr('保存到笔记', 'Save to note');
}

function refresh(focusKey) {
  if (pending) return;
  for (const element of content.querySelectorAll('[data-scroll]')) {
    positions.set(element.dataset.scroll, [element.scrollLeft, element.scrollTop]);
  }
  cleanup?.();
  for (const panel of content.querySelectorAll('dialog[open]')) panel.close();
  tools.replaceChildren();
  content.replaceChildren();
  changed();
  for (const tab of tabs.children) tab.setAttribute('aria-pressed', String(tab.dataset.focus === mode));
  ctx = {
    data, tools, content, view: data.views.find(view => view.kind === mode),
    tr, icon, id, display, refresh, changed, report, confirm, editRecord,
    addField: () => addField(ctx, 'singleSelect'),
  };
  cleanup = mode === 'grid' ? renderGrid(ctx) : renderBoard(ctx);
  for (const element of content.querySelectorAll('[data-scroll]')) {
    const point = positions.get(element.dataset.scroll);
    if (point) element.scrollTo(...point);
  }
  if (focusKey) {
    const target = [...app.querySelectorAll('[data-focus]')].find(el => el.dataset.focus === focusKey);
    (target ?? tabs.querySelector('[aria-pressed="true"]')).focus({ preventScroll: true });
  }
}

async function commit() {
  if (saving || document.querySelector('dialog[open]')) return;
  if (!pending) {
    if (ctx.flush?.() === false) return;
    try {
      pending = prepareCommit(structuredClone(data), tr);
    } catch (err) {
      report(err);
      return;
    }
  }
  // 宿主可能已写入正文但刷新失败。重试要逐字提交原始快照，避免覆盖已应用的正文块。
  saving = true;
  app.inert = true;
  save.lastElementChild.textContent = tr('保存中…', 'Saving…');
  notice.replaceChildren();
  try {
    await window.lionote.call('blocks.commit', pending);
    original = JSON.stringify(pending.data);
    pending = null;
    mark.hidden = true;
    notice.setAttribute('role', 'status');
    notice.textContent = tr('已保存到笔记', 'Saved to note');
    save.lastElementChild.textContent = tr('保存到笔记', 'Save to note');
  } catch (error) {
    save.lastElementChild.textContent = tr('保存到笔记', 'Save to note');
    report(tr('保存未确认。请原样重试，成功后再继续编辑。', 'Save not confirmed. Retry the same draft before editing. ') +
      (error?.message ?? ''), commit);
  } finally {
    saving = false;
    if (pending) {
      notice.querySelector('button')?.focus();
    } else {
      app.inert = false;
    }
  }
}

async function load() {
  notice.replaceChildren();
  app.setAttribute('aria-busy', 'true');
  try {
    await window.lionote.ready;
    updateLabels();
    applyAccent();
    const raw = await window.lionote.call('blocks.read');
    data = raw === null ? createTable(tr) : validate(structuredClone(raw), tr);
    original = raw === null ? null : JSON.stringify(data);
    const head = node('div', 'table-head');
    const controls = node('div', 'table-controls');
    head.append(name, node('span', 'separator'), tabs);
    controls.append(tools, node('span', 'separator'), save);
    toolbar.replaceChildren(head, controls);
    app.replaceChildren(toolbar, content);
    refresh();
  } catch (error) {
    cleanup?.();
    cleanup = null;
    app.replaceChildren();
    report(tr('无法打开表格。', 'Could not open the table. ') + (error?.message ?? ''), load);
  } finally {
    app.removeAttribute('aria-busy');
  }
}

// 正文与面板可以反色，强调色也可以很接近纸张。以内容底色为基准调整按钮对比度。
function applyAccent() {
  const theme = getComputedStyle(document.documentElement);
  const colors = ['--ln-bg', '--ln-text', '--ln-accent'].map(key => theme.getPropertyValue(key).trim());
  if (!colors.every(color => /^#[0-9a-f]{6}$/i.test(color))) return;
  const [paper, ink, accent] = colors.map(color => color.slice(1).match(/../g).map(pair => parseInt(pair, 16)));
  function luminance(rgb) {
    const [r, g, b] = rgb.map(component => {
      const v = component / 255;
      return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4;
    });
    return .2126 * r + .7152 * g + .0722 * b;
  }
  const base = luminance(paper);
  for (let step = 0; step <= 10; step++) {
    const mix = accent.map((c, i) => Math.round(c + (ink[i] - c) * step / 10));
    const value = luminance(mix);
    if ((Math.max(value, base) + .05) / (Math.min(value, base) + .05) >= 4.5) {
      document.body.style.setProperty('--primary', 'rgb(' + mix.join(',') + ')');
      break;
    }
  }
}

document.body.prepend(notice);
createTabs();
window.addEventListener('lionote-theme', () => {
  updateLabels();
  applyAccent();
});
load();
