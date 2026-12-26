import { icon } from './icons.js';

export function tr(zh, en) {
  return /^en(?:[-_]|$)/i.test(document.documentElement.lang) ? en : zh;
}

export function node(tag, className = '', text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

export function button(label, symbol, className, handler) {
  const button = node('button', className);
  button.type = 'button';
  if (symbol) button.append(icon(symbol));
  if (className.includes('icon-btn')) {
    button.setAttribute('aria-label', label);
    button.title = label;
  } else {
    button.append(node('span', '', label));
  }
  button.addEventListener('click', handler);
  return button;
}

// 使用原生对话框限制焦点，提交按钮自行处理，避免在沙箱内触发表单导航。
export function dialog(title, submitLabel, accept, { compact = false, danger = false } = {}) {
  const panel = node('dialog', compact ? 'entry-panel compact' : 'entry-panel');
  panel.setAttribute('aria-label', title);
  const content = node('div', 'entry-fields');
  const error = node('div', 'entry-error');
  error.setAttribute('role', 'alert');
  const actions = node('div', 'entry-actions');
  const cancel = button(tr('取消', 'Cancel'), null, 'secondary', () => panel.close());
  const apply = button(submitLabel, null, danger ? 'primary destructive' : 'primary', submit);
  actions.append(cancel, apply);
  panel.append(node('h2', '', title), content, error, actions);
  panel.addEventListener('close', () => panel.remove(), { once: true });

  function submit() {
    if (!panel.open) return;
    error.textContent = '';
    for (const control of content.querySelectorAll('input,textarea,select')) {
      if (!control.checkValidity()) {
        error.textContent = control.validationMessage;
        control.focus();
        return;
      }
    }
    try {
      if (accept() !== false) panel.close();
    } catch (err) {
      error.textContent = err.message;
    }
  }

  let composing = false;
  panel.addEventListener('compositionstart', () => { composing = true; });
  panel.addEventListener('compositionend', () => { composing = false; });
  panel.addEventListener('keydown', event => {
    if (composing || event.isComposing || event.keyCode === 229) {
      if (event.key === 'Escape') event.preventDefault();
      return;
    }
    if (event.key === 'Enter' && event.target instanceof HTMLInputElement) {
      event.preventDefault();
      if (!event.repeat) submit();
    }
  });
  function show() {
    document.body.append(panel);
    const first = content.querySelector('input,select,textarea') ?? cancel;
    first.autofocus = true;
    panel.showModal();
  }
  return { panel, content, actions, show };
}

export function confirm(title, message, actionLabel = tr('删除', 'Delete')) {
  return new Promise(resolve => {
    const box = dialog(title, actionLabel, () => resolve(true), { compact: true, danger: true });
    box.content.append(node('p', 'entry-full', message));
    box.panel.addEventListener('close', () => resolve(false), { once: true });
    box.show();
  });
}

export function labeled(name, control, wide = false) {
  const label = node('label', wide ? 'entry-full' : '');
  label.append(node('span', '', name), control);
  return label;
}

export function requireName(control, message) {
  const value = control.value.trim();
  if (!value) {
    control.setCustomValidity(message);
    control.addEventListener('input', () => control.setCustomValidity(''), { once: true });
    control.reportValidity();
    control.focus();
    return null;
  }
  return value;
}

export function cellInput(field, value) {
  const type = field.type;
  if (type === 'singleSelect' || type === 'checkbox') {
    const select = node('select');
    select.add(new Option(tr('未填写', 'Empty'), ''));
    if (type === 'singleSelect') {
      for (const option of field.options) select.add(new Option(option.name, option.id));
    } else {
      select.add(new Option(tr('已勾选', 'Checked'), 'true'));
      select.add(new Option(tr('未勾选', 'Unchecked'), 'false'));
    }
    select.value = value ?? '';
    return select;
  }
  const multiline = type === 'text' && /[\r\n]/.test(value ?? '');
  const input = node(multiline ? 'textarea' : 'input');
  if (!multiline) input.type = type;
  if (type === 'date') {
    input.min = '0001-01-01';
    input.max = '9999-12-31';
  }
  if (type === 'number') input.step = 'any';
  input.value = value ?? '';
  return input;
}

export function cellValue(field, control) {
  if (!control.value) return null;
  if (field.type === 'checkbox') return control.value === 'true';
  if (field.type === 'number') return control.valueAsNumber;
  return control.value;
}
