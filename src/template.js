const PLACEHOLDERS = ['ticketId', 'summary', 'reporter', 'project'];

function render(text, values) {
  const map = values || {};
  return String(text || '').replace(/\{(\w+)\}/g, (match, name) => {
    if (PLACEHOLDERS.indexOf(name) === -1) {
      return match;
    }
    const value = map[name];
    return value === undefined || value === null ? '' : String(value);
  });
}

module.exports = {
  PLACEHOLDERS: PLACEHOLDERS,
  render: render
};
