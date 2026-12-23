export const PLACEHOLDERS = ['ticketId', 'summary', 'reporter', 'project'];

const UNTRUSTED = ['summary', 'reporter'];
const MARKDOWN = /[\\`*_{}[\]()<>#~|!&]/g;
const LINK_START = /(@|:(?=\/\/)|www(?=\.))/gi;
const BREAK = '\u200B';
const MAX_VALUE = 300;

export type Values = Record<string, unknown>;

export function plain(value: unknown): string {
  return String(value).replace(/\s+/g, ' ').split(BREAK).join('').trim().slice(0, MAX_VALUE)
    .replace(MARKDOWN, '\\$&')
    .replace(LINK_START, '$1' + BREAK);
}

export function render(text: unknown, values?: Values | null): string {
  const map = values ?? {};
  return String(text || '').replace(/\{(\w+)\}/g, (match: string, name: string) => {
    if (!PLACEHOLDERS.includes(name)) {
      return match;
    }
    const value = map[name];
    if (value === undefined || value === null) {
      return '';
    }
    return UNTRUSTED.includes(name) ? plain(value) : String(value);
  });
}
