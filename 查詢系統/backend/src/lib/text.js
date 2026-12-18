function escapeRegex(value) {
  return String(value || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function containsRegex(value) {
  return new RegExp(escapeRegex(value), "i");
}

function clean(value) {
  if (value === null || value === undefined) return "";
  return String(value).trim();
}

function uniqueJoin(values) {
  const seen = new Set();
  const list = [];
  for (const value of values || []) {
    const text = clean(value);
    if (!text || seen.has(text)) continue;
    seen.add(text);
    list.push(text);
  }
  return list.join(" | ");
}

module.exports = {
  escapeRegex,
  containsRegex,
  clean,
  uniqueJoin,
};
