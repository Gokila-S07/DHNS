function renderTemplate(text, payload) {
  return String(text || "").replace(/\{(\w+)\}/g, (_, key) => {
    if (payload[key] === undefined || payload[key] === null) {
      return `{${key}}`;
    }
    return String(payload[key]);
  });
}

module.exports = { renderTemplate };
