const defaultMenuColumns = [
  { key: 'item', label: '品項', fixed: true },
  { key: 'field:細項', label: '細項' },
  { key: 'field:份量', label: '份量' },
  { key: 'field:糖量', label: '糖量' },
  { key: 'field:冰量', label: '冰量' },
  { key: 'field:加料', label: '加料' },
  { key: 'field:口味', label: '口味' },
  { key: 'unit', label: '單價', fixed: true },
  { key: 'quantity', label: '數量', fixed: true },
  { key: 'total', label: '總價', fixed: true },
  { key: 'note', label: '備註' }
];

const menuFieldAliases = new Map([
  ['糖度', '糖量'], ['甜度', '糖量'], ['冰度', '冰量']
]);

export function menuFieldKey(field) {
  return 'field:' + (menuFieldAliases.get(field.label) ?? field.label);
}

export function resolveMenuColumns(items, preferences = []) {
  const fields = items.flatMap(item => item.fields);
  const defaults = defaultMenuColumns.map(column => ({ ...column }));
  const known = new Set(defaults.map(column => column.key));
  const custom = [];
  for (const field of fields) {
    const key = menuFieldKey(field);
    if (!known.has(key)) {
      custom.push({ key, label: field.label });
      known.add(key);
    }
  }
  defaults.splice(defaults.findIndex(column => column.key === 'unit'), 0, ...custom);
  const required = new Set(fields.filter(field => field.required).map(menuFieldKey));
  const optional = new Map(defaults.filter(column => !column.fixed).map(column => [column.key, column]));
  const ordered = new Map();
  for (const choice of preferences) {
    const column = optional.get(choice.key);
    if (column) ordered.set(column.key, { ...column, hidden: choice.hidden === true && !required.has(column.key) });
  }
  for (const [key, column] of optional) {
    if (!ordered.has(key)) ordered.set(key, { ...column, hidden: false });
  }
  const options = ordered.values();
  return defaults.map(column => {
    if (column.fixed) return column;
    const selected = options.next().value;
    return { ...selected, required: required.has(selected.key) };
  });
}
