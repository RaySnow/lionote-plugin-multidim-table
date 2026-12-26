// 只使用内置路径，避免把表格内容解释成 SVG 标记。
const shapes = {
  table: 'M4 4H20Q21 4 21 5V19Q21 20 20 20H4Q3 20 3 19V5Q3 4 4 4ZM3 9H21M9 9V20M3 14.5H21',
  grid: 'M3 4H21V20H3ZM3 9H21M3 14.5H21M9 4V20M15 4V20',
  board: 'M5 4H19Q21 4 21 6V18Q21 20 19 20H5Q3 20 3 18V6Q3 4 5 4ZM9 4V20M15 4V20',
  group: 'M2 7L12 2L22 7L12 12ZM2 12L12 17L22 12M2 17L12 22L22 17',
  plus: 'M5 12H19M12 5V19',
  more: 'M5 12h.25M12 12h.25M19 12h.25',
  edit: 'M4 16L16 4Q18 2 20 4T20 8L8 20L3 21ZM14 6L18 10',
  trash: 'M3 6H21M9 6V3H15V6M5 6L6 19Q6 21 8 21H16Q18 21 18 19L19 6M10 10V17M14 10V17',
  refresh: 'M20 9A8.5 8.5 0 0 0 4 8M20 4V9H15M4 15A8.5 8.5 0 0 0 20 16M4 20V15H9',
  search: 'M17 10.5A6.5 6.5 0 1 1 4 10.5A6.5 6.5 0 1 1 17 10.5M15 15L21 21',
  filter: 'M3 6H21M6 12H18M10 18H14',
  sort: 'M7 20V4M3 8L7 4L11 8M17 4V20M13 16L17 20L21 16',
  clear: 'M5 5L19 19M5 19L19 5',
  close: 'M6 6L18 18M6 18L18 6',
  chevron: 'M6 9L12 15L18 9',
  check: 'M4 12L10 18L20 6',
  move: 'M3 8H20L16 4M21 16H4L8 20',
  drop: 'M12 3v11m-4-4 4 4 4-4M4 15v3.5A1.5 1.5 0 0 0 5.5 20h13a1.5 1.5 0 0 0 1.5-1.5V15',
  up: 'M12 20V4M5 11L12 4L19 11',
  down: 'M12 4V20M5 13L12 20L19 13',
  left: 'M20 12H4L11 5M4 12L11 19',
  right: 'M4 12H20L13 5M20 12L13 19',
  expand: 'M14 4H20V10M20 4L14 10M4 14V20H10M4 20L10 14',
  type: 'M4 7V4H20V7M12 4V20M8 20H16',
  number: 'M10 3L6 21M18 3L14 21M4 8H21M3 16H20',
  checkbox: 'M20 10V19Q20 21 18 21H5Q3 21 3 19V6Q3 4 5 4H15M8 11L12 15L21 5',
  select: 'M21 12A9 9 0 1 1 3 12A9 9 0 1 1 21 12M8 10L12 14L16 10',
  circle: 'M21 12A9 9 0 1 1 3 12A9 9 0 1 1 21 12',
  dot: 'M21 12A9 9 0 1 1 3 12A9 9 0 1 1 21 12M14 12A2 2 0 1 1 10 12A2 2 0 1 1 14 12',
  progress: 'M21 12A9 9 0 1 1 3 12A9 9 0 1 1 21 12M12 7V12L15 15',
  done: 'M21 12A9 9 0 1 1 3 12A9 9 0 1 1 21 12M8 12L11 15L16 9',
  calendar: 'M5 5H19Q21 5 21 7V19Q21 21 19 21H5Q3 21 3 19V7Q3 5 5 5ZM3 10H21M8 3V7M16 3V7',
  tag: 'M3 4H13L22 13L13 22L3 12ZM8 8H8.2',
  columns: 'M4 4H20V20H4ZM12 4V20',
  alert: 'M12 8V13M12 17V17.2M21.5 12A9.5 9.5 0 1 1 2.5 12A9.5 9.5 0 1 1 21.5 12',
  grip: 'M8 5h.2M8 12h.2M8 19h.2M16 5h.2M16 12h.2M16 19h.2',
  save: 'M4 4H16L20 8V20H4ZM8 4V10H15V4M8 20V14H16V20',
};

export function icon(name, size = 16) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  const path = document.createElementNS(ns, 'path');
  const attrs = {
    viewBox: '0 0 24 24', width: size, height: size, fill: 'none',
    stroke: 'currentColor', 'stroke-width': 1.75, 'stroke-linejoin': 'round',
    'stroke-linecap': 'round', 'aria-hidden': 'true',
  };
  for (const [key, value] of Object.entries(attrs)) svg.setAttribute(key, value);
  path.setAttribute('d', shapes[name] ?? shapes.circle);
  svg.append(path);
  return svg;
}
