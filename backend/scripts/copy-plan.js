/* What is copied from the old PostgreSQL database: every table and column it has, parents before children.
   Tables and columns added later (MySQL only) keep their default values; anything missing in the new database stops the copy. */
export function copyPlan(now, old) {
  const cols = m => m.fields.filter(f => f.kind !== "object"), added = [], left = [];
  for (const o of old) {
    const n = now.find(m => m.name === o.name); if (!n) throw new Error(`The new database has no table ${o.name}.`);
    const lost = cols(o).find(f => !cols(n).some(x => x.name === f.name)); if (lost) throw new Error(`The new database has no column ${o.name}.${lost.name}.`);
    left.push({ ...n, cols: cols(n).filter(f => cols(o).some(x => x.name === f.name)) });
  }
  for (const n of now) { const o = old.find(m => m.name === n.name); if (!o) added.push(n.name); else for (const f of cols(n)) if (!cols(o).some(x => x.name === f.name)) added.push(`${n.name}.${f.name}`); }
  const models = [];
  while (left.length) {
    const i = left.findIndex(m => m.fields.every(f => !f.relationFromFields?.length || f.type === m.name || models.some(x => x.name === f.type)));
    if (i < 0) throw new Error("Tables depend on each other in a circle.");
    models.push(...left.splice(i, 1));
  }
  return { models, added: added.sort() };
}
