import {setTranslations} from '@jetbrains/ring-ui-built/components/i18n/i18n';
import {de as dateFnsDe, enGB as dateFnsEn} from 'date-fns/locale';

export type Lang = 'de' | 'en';

const en = {
  requestFailed: 'The request to the app backend failed.',
  loadFailed: 'Could not load the settings for automatic replies.',
  saveFailed: 'The settings could not be saved.',
  saved: 'Automatic replies saved.',
  enabledLabel: 'Automatic replies',
  intro: 'Answer new tickets and customer replies automatically. The first enabled rule that fits the event and the time sends its text as a public comment.',
  notHelpdesk: 'Automatic replies are only available in helpdesk projects. In this project the app does nothing.',
  enabled: 'Send automatic replies',
  disabledHint: 'Automatic replies are switched off for this project.',
  author: 'Reply as',
  authorHint: 'The reply is posted in the name of this account, for example a service account or an agent. The account needs the permission to comment in this project.',
  authorPlaceholder: 'Select an account',
  authorFilter: 'Search by name or login',
  authorNotFound: 'No account found',
  timeZone: 'Time zone',
  timeZoneHint: 'Periods and business hours of the rules are in this time zone. It is {time} there now.',
  timeZonePlaceholder: 'Select a time zone',
  timeZoneFilter: 'Search time zone',
  cooldown: 'Cooldown',
  cooldownUnit: 'hours',
  cooldownHint: 'After an automatic reply, further customer replies in the same ticket are not answered again during this time. This also prevents e-mail loops with other auto responders.',
  rules: 'Rules',
  rulesHint: 'Rules are checked from top to bottom. Only the first rule that fits answers.',
  noRules: 'There are no rules yet. Add a rule to send automatic replies.',
  addRule: 'Add rule',
  ruleLimit: 'A project can have at most {max} rules.',
  newRuleName: 'New rule',
  ruleName: 'Name',
  ruleNamePlaceholder: 'For example: Company holidays',
  trigger: 'Reply to',
  triggerCreated: 'New tickets',
  triggerReply: 'Customer replies',
  triggerBoth: 'Both',
  schedule: 'Active',
  scheduleAlways: 'Always',
  schedulePeriod: 'During a period',
  scheduleOutsideHours: 'Outside business hours',
  periodFrom: 'From',
  periodTo: 'Until',
  periodHint: 'Leave one of them empty for an open start or an open end.',
  businessDays: 'Business days',
  businessHours: 'Business hours',
  businessHoursHint: 'The rule answers before the start, from the end and on all other days.',
  hoursTo: 'to',
  text: 'Reply text',
  textPlaceholder: 'Thank you for your message. We are out of the office until …',
  textHint: 'Markdown is supported. Add a placeholder:',
  placeholderTicketId: 'Ticket ID',
  placeholderSummary: 'Summary',
  placeholderReporter: 'Name of the customer',
  placeholderProject: 'Project name',
  activeNow: 'Active now',
  inactive: 'Off',
  edit: 'Edit',
  done: 'Done',
  moveUp: 'Move up',
  moveDown: 'Move down',
  remove: 'Delete',
  save: 'Save',
  discard: 'Discard changes',
  unsaved: 'Unsaved changes',
  summaryAlways: 'Always',
  summaryFromTo: '{from} until {to}',
  summaryFrom: 'From {from}',
  summaryTo: 'Until {to}',
  summaryPeriodOpen: 'Period not set',
  summaryOutside: 'Outside {days}, {start}–{end}',
  statusSent: 'Automatic replies sent: {count}',
  statusLast: 'Last one {date} in {issue}',
  updatedBy: 'Last changed by {name}',
  updatedAt: 'on {date}',
  aiAssisted: 'ai-assisted',
  aiAssistedHint: 'Done by an AI assistant via MCP',
  statusError: 'The automatic reply in {issue} could not be sent {date}: {error}'
};

type Messages = typeof en;

const de: Messages = {
  requestFailed: 'Die Anfrage an das App-Backend ist fehlgeschlagen.',
  loadFailed: 'Die Einstellungen für automatische Antworten konnten nicht geladen werden.',
  saveFailed: 'Die Einstellungen konnten nicht gespeichert werden.',
  saved: 'Automatische Antworten gespeichert.',
  enabledLabel: 'Automatische Antworten',
  intro: 'Beantworte neue Tickets und Kundenantworten automatisch. Die erste aktive Regel, die zum Ereignis und zur Zeit passt, sendet ihren Text als öffentlichen Kommentar.',
  notHelpdesk: 'Automatische Antworten gibt es nur in Helpdesk-Projekten. In diesem Projekt macht die App nichts.',
  enabled: 'Automatische Antworten senden',
  disabledHint: 'Automatische Antworten sind für dieses Projekt ausgeschaltet.',
  author: 'Antworten als',
  authorHint: 'Die Antwort wird im Namen dieses Kontos gepostet, zum Beispiel ein Service-Account oder ein Agent. Das Konto braucht die Berechtigung, in diesem Projekt zu kommentieren.',
  authorPlaceholder: 'Konto auswählen',
  authorFilter: 'Nach Name oder Login suchen',
  authorNotFound: 'Kein Konto gefunden',
  timeZone: 'Zeitzone',
  timeZoneHint: 'Zeiträume und Geschäftszeiten der Regeln gelten in dieser Zeitzone. Dort ist es jetzt {time}.',
  timeZonePlaceholder: 'Zeitzone auswählen',
  timeZoneFilter: 'Zeitzone suchen',
  cooldown: 'Sperrzeit',
  cooldownUnit: 'Stunden',
  cooldownHint: 'Nach einer automatischen Antwort werden weitere Kundenantworten im selben Ticket in dieser Zeit nicht erneut beantwortet. Das verhindert auch E-Mail-Schleifen mit anderen Autorespondern.',
  rules: 'Regeln',
  rulesHint: 'Die Regeln werden von oben nach unten geprüft. Nur die erste passende Regel antwortet.',
  noRules: 'Es gibt noch keine Regeln. Füge eine Regel hinzu, um automatische Antworten zu senden.',
  addRule: 'Regel hinzufügen',
  ruleLimit: 'Ein Projekt kann höchstens {max} Regeln haben.',
  newRuleName: 'Neue Regel',
  ruleName: 'Name',
  ruleNamePlaceholder: 'Zum Beispiel: Betriebsferien',
  trigger: 'Antworten auf',
  triggerCreated: 'Neue Tickets',
  triggerReply: 'Kundenantworten',
  triggerBoth: 'Beides',
  schedule: 'Aktiv',
  scheduleAlways: 'Immer',
  schedulePeriod: 'In einem Zeitraum',
  scheduleOutsideHours: 'Außerhalb der Geschäftszeiten',
  periodFrom: 'Von',
  periodTo: 'Bis',
  periodHint: 'Lass eines der beiden Felder leer für einen offenen Beginn oder ein offenes Ende.',
  businessDays: 'Geschäftstage',
  businessHours: 'Geschäftszeiten',
  businessHoursHint: 'Die Regel antwortet vor dem Beginn, ab dem Ende und an allen anderen Tagen.',
  hoursTo: 'bis',
  text: 'Antworttext',
  textPlaceholder: 'Vielen Dank für Ihre Nachricht. Wir sind bis zum … nicht im Büro',
  textHint: 'Markdown wird unterstützt. Platzhalter einfügen:',
  placeholderTicketId: 'Ticket-ID',
  placeholderSummary: 'Zusammenfassung',
  placeholderReporter: 'Name des Kunden',
  placeholderProject: 'Projektname',
  activeNow: 'Jetzt aktiv',
  inactive: 'Aus',
  edit: 'Bearbeiten',
  done: 'Fertig',
  moveUp: 'Nach oben',
  moveDown: 'Nach unten',
  remove: 'Löschen',
  save: 'Speichern',
  discard: 'Änderungen verwerfen',
  unsaved: 'Nicht gespeicherte Änderungen',
  summaryAlways: 'Immer',
  summaryFromTo: '{from} bis {to}',
  summaryFrom: 'Ab {from}',
  summaryTo: 'Bis {to}',
  summaryPeriodOpen: 'Zeitraum nicht festgelegt',
  summaryOutside: 'Außerhalb {days}, {start}–{end}',
  statusSent: 'Gesendete automatische Antworten: {count}',
  statusLast: 'Zuletzt {date} in {issue}',
  updatedBy: 'Zuletzt geändert von {name}',
  updatedAt: 'am {date}',
  aiAssisted: 'ai-assisted',
  aiAssistedHint: 'Von einem KI-Assistenten per MCP ausgeführt',
  statusError: 'Die automatische Antwort in {issue} konnte {date} nicht gesendet werden: {error}'
};

function detectLang(): Lang {
  const value = (typeof YTApp !== 'undefined' && YTApp.locale ? YTApp.locale : navigator.language).toLowerCase();
  return value.startsWith('de') ? 'de' : 'en';
}

export const lang: Lang = detectLang();
export const locale = lang === 'de' ? 'de-DE' : 'en-GB';
export const dateFnsLocale = lang === 'de' ? dateFnsDe : dateFnsEn;

const messages: Messages = lang === 'de' ? de : en;

if (lang === 'de') {
  setTranslations({
    cancel: 'Abbrechen',
    clear: 'Leeren',
    close: 'Schließen',
    loading: 'Wird geladen…',
    dismiss: 'Schließen',
    selectDate: 'Datum auswählen',
    setDate: 'Datum setzen',
    setDateTime: 'Datum und Uhrzeit setzen',
    selectOption: 'Option auswählen',
    filterItems: 'Einträge filtern',
    noOptionsFound: 'Keine Einträge gefunden'
  });
}

export type MessageKey = keyof Messages;

export function t(key: MessageKey, params: Record<string, string | number> = {}): string {
  return messages[key].replace(/\{(\w+)\}/g, (match, name: string) =>
    (params[name] === undefined ? match : String(params[name])));
}
