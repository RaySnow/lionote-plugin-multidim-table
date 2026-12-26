export const MAX_FIELDS = 24;
export const MAX_RECORDS = 300;
export const MAX_ENCODED = 28 * 1024;

export function createTable(tr) {
  return {
    title: tr('选题管理', 'Topic planner'),
    primaryFieldId: 'topic',
    fields: [
      { id: 'topic', type: 'text', name: tr('选题', 'Topic') },
      { id: 'status', type: 'singleSelect', name: tr('状态', 'Status'), options: [
        { id: 'todo', name: tr('待写', 'To do') },
        { id: 'writing', name: tr('写作中', 'Writing') },
        { id: 'done', name: tr('已发布', 'Published') },
      ] },
      { id: 'date', type: 'date', name: tr('发布日期', 'Publish date') },
    ],
    records: [],
    views: [
      { id: 'grid', kind: 'grid', filter: null, sort: null },
      { id: 'board', kind: 'kanban', groupBy: 'status', filter: null, sort: null },
    ],
  };
}

export function display(field, value) {
  if (value == null) return '';
  if (field.type === 'singleSelect') return field.options.find(o => o.id === value)?.name ?? '';
  if (field.type === 'checkbox') return value ? '✓' : '—';
  return String(value);
}

function accepts(field, value) {
  if (value == null) return true;
  switch (field.type) {
    case 'text': return typeof value === 'string';
    case 'number': return Number.isFinite(value);
    case 'checkbox': return typeof value === 'boolean';
    case 'singleSelect': return field.options.some(option => option.id === value);
    case 'date':
      return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
        !value.startsWith('0000') && Number.isFinite(Date.parse(value)) &&
        new Date(value).toISOString().slice(0, 10) === value;
    default: return false;
  }
}

function isMap(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function validId(value) {
  return typeof value === 'string' && !!value.trim() && !Object.hasOwn(Object.prototype, value) &&
    !/[\u0000-\u001f]/.test(value);
}

function named(value) {
  return typeof value === 'string' && !!value.trim();
}

function indexed(items, check) {
  check(Array.isArray(items));
  const byId = new Map();
  for (const item of items) {
    check(isMap(item) && validId(item.id) && !byId.has(item.id));
    byId.set(item.id, item);
  }
  return byId;
}

// 读取与提交共用校验。原样保留用户字段顺序和扩展属性，坏数据不能回退成空表覆盖正文。
export function validate(data, tr) {
  function check(valid) {
    if (!valid) throw Error(tr('表格数据格式无效，请检查原始记录和视图设置。', 'Invalid table data. Check the original records and views.'));
  }
  check(isMap(data) && named(data.title));
  check(Array.isArray(data.fields) && Array.isArray(data.records));
  if (data.fields.length > MAX_FIELDS || data.records.length > MAX_RECORDS) {
    throw Error(tr('每张表最多 24 个字段、300 条记录。', 'Tables support up to 24 fields and 300 records.'));
  }
  const fields = indexed(data.fields, check);
  check(fields.get(data.primaryFieldId)?.type === 'text');
  for (const field of fields.values()) {
    check(named(field.name) && ['text', 'singleSelect', 'date', 'number', 'checkbox'].includes(field.type));
    if (field.type === 'singleSelect' || field.options != null) {
      for (const option of indexed(field.options, check).values()) check(named(option.name));
    }
  }
  const records = indexed(data.records, check);
  for (const row of records.values()) {
    check(isMap(row.cells));
    for (const [key, value] of Object.entries(row.cells)) {
      check(fields.has(key) && accepts(fields.get(key), value));
    }
  }
  indexed(data.views, check);
  for (const view of data.views) check(named(view.kind));
  for (const kind of ['grid', 'kanban']) {
    check(data.views.filter(view => view.kind === kind).length === 1);
  }
  const { filter, sort } = data.views.find(view => view.kind === 'grid');
  if (filter != null) {
    check(isMap(filter) && fields.has(filter.fieldId) && Object.hasOwn(filter, 'equals') &&
      accepts(fields.get(filter.fieldId), filter.equals));
  }
  if (sort != null) {
    check(isMap(sort) && fields.has(sort.fieldId) && ['asc', 'desc'].includes(sort.direction));
  }
  const board = data.views.find(view => view.kind === 'kanban');
  check(board.groupBy == null || fields.get(board.groupBy)?.type === 'singleSelect');
  if (board.order != null) {
    check(Array.isArray(board.order) && board.order.every(validId));
    board.order = [...new Set(board.order.filter(key => records.has(key)))];
  }
  return data;
}

export function preview(data) {
  const fields = data.fields.slice(0, 6);
  return {
    kind: 'table',
    title: data.title.replace(/[\r\n\u2028\u2029]+/g, ' '),
    recordCount: data.records.length,
    headers: fields.map(field => field.name),
    rows: data.records.slice(0, 3).map(row =>
      fields.map(field => display(field, row.cells[field.id]))),
  };
}

export function prepareCommit(data, tr) {
  validate(data, tr);
  const fallback = preview(data);
  // SDK 不暴露 instanceId，按宿主生成的 UUID 和本地试装前缀预留空间。
  const envelope = {
    type: 'test:studio.multidim-table/database',
    schemaVersion: 1,
    instanceId: '00000000-0000-0000-0000-000000000000',
    data, fallback,
  };
  const bytes = new TextEncoder().encode(JSON.stringify(envelope)).length;
  if (4 * Math.ceil(bytes / 3) > MAX_ENCODED) {
    throw Error(tr('正文块编码后超过 28 KiB，请缩短内容或将部分记录分到另一张表。', 'The encoded block exceeds 28 KiB. Shorten the content or split the records into another table.'));
  }
  return { data, fallback };
}
