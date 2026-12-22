const PLACEHOLDERS = ['ticketId', 'summary', 'reporter', 'project'];
const UNTRUSTED = ['summary', 'reporter'];
const MARKDOWN = /[\\`*_{}[\]()<>#~|!&]/g;
const LINK_START = /(@|:(?=\/\/)|www(?=\.))/gi;
const BREAK = '\u200B';
const MAX_VALUE = 300;

function plain(value) {
  return String(value).replace(/\s+/g, ' ').split(BREAK).join('').trim().slice(0, MAX_VALUE)
    .replace(MARKDOWN, '\\$&')
    .replace(LINK_START, '$1' + BREAK);
}

function render(text, values) {
  const map = values || {};
  return String(text || '').replace(/\{(\w+)\}/g, (match, name) => {
    if (PLACEHOLDERS.indexOf(name) === -1) {
      return match;
    }
    const value = map[name];
    if (value === undefined || value === null) {
      return '';
    }
    return UNTRUSTED.indexOf(name) === -1 ? String(value) : plain(value);
  });
}

module.exports = {
  PLACEHOLDERS: PLACEHOLDERS,
  plain: plain,
  render: render
};
