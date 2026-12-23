import type {Params} from './errors';

export type Language = 'de' | 'en';

const MESSAGES: Record<Language, Record<string, string>> = {
  de: {
    unknownError: 'Unerwarteter Fehler. Die Details stehen im Log der App.',
    invalidBody: 'Ungültiger Request-Body.',
    notHelpdesk: 'Automatische Antworten gibt es nur in Helpdesk-Projekten.',
    projectNotFound: 'Das Projekt {project} wurde nicht gefunden.',
    manageDenied: 'Dafür ist die Berechtigung „Projekt aktualisieren“ im Projekt nötig.',
    ruleNotFound: 'Im Projekt {project} gibt es keine Regel „{rule}“.',
    enabledRequired: 'Bitte angeben, ob ein- oder ausgeschaltet werden soll.',
    authorRequired: 'Bitte ein Konto auswählen, in dessen Namen geantwortet wird.',
    authorNotFound: 'Das Benutzerkonto {login} gibt es nicht.',
    authorBanned: 'Das Benutzerkonto {login} ist gesperrt.',
    authorNotAllowed: 'Das Benutzerkonto {login} ist kein Agent dieses Projekts. Nur Agenten können als Absender verwendet werden.',
    timeZoneRequired: 'Bitte eine Zeitzone auswählen.',
    timeZoneInvalid: 'Die Zeitzone {timeZone} ist YouTrack nicht bekannt.',
    cooldownInvalid: 'Die Sperrzeit muss zwischen {min} und {max} Stunden liegen.',
    tooManyRules: 'Ein Projekt kann höchstens {max} Regeln haben.',
    ruleNameRequired: 'Regel {index} braucht einen Namen.',
    ruleNameTooLong: 'Der Name der Regel „{name}“ ist zu lang (höchstens {max} Zeichen).',
    ruleTextRequired: 'Die Regel „{name}“ braucht einen Antworttext.',
    ruleTextTooLong: 'Der Antworttext der Regel „{name}“ ist zu lang (höchstens {max} Zeichen).',
    periodRequired: 'Die Regel „{name}“ braucht einen Beginn oder ein Ende für den Zeitraum.',
    periodInvalid: 'Der Zeitraum der Regel „{name}“ ist ungültig.',
    periodOrder: 'Bei der Regel „{name}“ muss das Ende des Zeitraums nach dem Beginn liegen.',
    hoursInvalid: 'Die Geschäftszeiten der Regel „{name}“ sind ungültig.',
    hoursOrder: 'Bei der Regel „{name}“ muss das Ende der Geschäftszeiten nach dem Beginn liegen.',
    daysRequired: 'Die Regel „{name}“ braucht mindestens einen Geschäftstag.',
    scheduleInvalid: 'Die Regel „{name}“ hat einen unbekannten Zeitplan.',
    triggerInvalid: 'Die Regel „{name}“ hat einen unbekannten Auslöser.',
    waitInvalid: 'Die Wartezeit der Regel „{name}“ ist ungültig.',
    waitHoursInvalid: 'Die Wartezeit der Regel „{name}“ muss zwischen {min} und {max} Stunden liegen.',
    waitBeforeInvalid: 'Der Vorlauf der Regel „{name}“ muss zwischen 0 und {max} Minuten liegen.',
    waitFieldRequired: 'Die Regel „{name}“ braucht das SLA-Feld mit der Frist.',
    ruleUnavailable: 'Die Regel gibt es nicht mehr oder sie ist deaktiviert.'
  },
  en: {
    unknownError: 'Unexpected error. The details are in the log of the app.',
    invalidBody: 'Invalid request body.',
    notHelpdesk: 'Automatic replies are only available in helpdesk projects.',
    projectNotFound: 'The project {project} was not found.',
    manageDenied: 'This needs the permission "Update Project" in the project.',
    ruleNotFound: 'The project {project} has no rule "{rule}".',
    enabledRequired: 'Please state whether to switch on or off.',
    authorRequired: 'Please select the account that replies.',
    authorNotFound: 'The user account {login} does not exist.',
    authorBanned: 'The user account {login} is banned.',
    authorNotAllowed: 'The user account {login} is not an agent of this project. Only agents can be used as the sender.',
    timeZoneRequired: 'Please select a time zone.',
    timeZoneInvalid: 'YouTrack does not know the time zone {timeZone}.',
    cooldownInvalid: 'The cooldown must be between {min} and {max} hours.',
    tooManyRules: 'A project can have at most {max} rules.',
    ruleNameRequired: 'Rule {index} needs a name.',
    ruleNameTooLong: 'The name of the rule "{name}" is too long (at most {max} characters).',
    ruleTextRequired: 'The rule "{name}" needs a reply text.',
    ruleTextTooLong: 'The reply text of the rule "{name}" is too long (at most {max} characters).',
    periodRequired: 'The rule "{name}" needs a start or an end for its period.',
    periodInvalid: 'The period of the rule "{name}" is invalid.',
    periodOrder: 'The period of the rule "{name}" must end after it starts.',
    hoursInvalid: 'The business hours of the rule "{name}" are invalid.',
    hoursOrder: 'The business hours of the rule "{name}" must end after they start.',
    daysRequired: 'The rule "{name}" needs at least one business day.',
    scheduleInvalid: 'The rule "{name}" has an unknown schedule.',
    triggerInvalid: 'The rule "{name}" has an unknown trigger.',
    waitInvalid: 'The waiting time of the rule "{name}" is invalid.',
    waitHoursInvalid: 'The waiting time of the rule "{name}" must be between {min} and {max} hours.',
    waitBeforeInvalid: 'The lead time of the rule "{name}" must be between 0 and {max} minutes.',
    waitFieldRequired: 'The rule "{name}" needs the SLA field with the deadline.',
    ruleUnavailable: 'The rule no longer exists or is disabled.'
  }
};

export function normalizeLanguage(value: unknown): Language {
  const text = String(value || '').trim().toLowerCase();
  return /^(de([_-]|$)|german|deutsch)/.test(text) ? 'de' : 'en';
}

interface LanguageSource {
  request: {getParameter(name: string): string | null | undefined};
}

export function language(ctx: LanguageSource): Language {
  try {
    return normalizeLanguage(ctx.request.getParameter('lang'));
  } catch {
    return 'en';
  }
}

export function translate(lang: unknown, key: string, params?: Params | null): string {
  const messages = MESSAGES[normalizeLanguage(lang)];
  const template = messages[key] || MESSAGES.en[key] || key;
  const values = params ?? {};
  return template.replace(/\{(\w+)\}/g, (match: string, name: string) => (values[name] === undefined ? match : String(values[name])));
}

export function isKnown(error: unknown): error is {code: string; params?: Params} {
  const candidate = error as {code?: unknown} | null | undefined;
  return !!candidate && typeof candidate.code === 'string' && Object.prototype.hasOwnProperty.call(MESSAGES.en, candidate.code);
}

export function errorMessage(lang: unknown, error: unknown): string {
  return isKnown(error) ? translate(lang, error.code, error.params) : translate(lang, 'unknownError');
}
