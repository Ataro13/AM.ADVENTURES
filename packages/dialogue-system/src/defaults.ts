import { createId } from '@am-adventure/core';
import type {
  ChoiceOption,
  Dialogue,
  DialogueEdge,
  DialogueNode,
  DialogueNodeKind,
  NodePosition,
} from './schema.js';

/** Creates a fresh localization table with a single default locale. */
export function createLocalization(defaultLocale = 'en'): Dialogue['localization'] {
  return { locales: [defaultLocale], defaultLocale, texts: { [defaultLocale]: {} } };
}

/** Generates a localization key that is unused inside the dialogue. */
export function nextTextKey(dialogue: Dialogue): string {
  const used = new Set<string>();
  for (const perLocale of Object.values(dialogue.localization.texts)) {
    for (const key of Object.keys(perLocale)) used.add(key);
  }
  for (const node of dialogue.nodes) {
    if (node.kind === 'line') used.add(node.textKey);
    if (node.kind === 'choice') {
      for (const option of node.options) used.add(option.textKey);
    }
  }
  let n = used.size + 1;
  while (used.has(`text_${n}`)) n += 1;
  return `text_${n}`;
}

/** Creates a node of the given kind with editor-friendly defaults. */
export function createDialogueNode(
  kind: DialogueNodeKind,
  position: NodePosition,
  dialogue?: Dialogue,
): DialogueNode {
  const id = createId();
  const base = { id, position };
  const freshKey = (): string => (dialogue ? nextTextKey(dialogue) : `text_${id.slice(0, 8)}`);
  switch (kind) {
    case 'start':
      return { ...base, kind };
    case 'line':
      return {
        ...base,
        kind,
        characterId: null,
        textKey: freshKey(),
        emotion: '',
        portrait: null,
        voice: null,
        textSpeed: 45,
        durationMs: null,
        conditions: [],
      };
    case 'choice':
      return {
        ...base,
        kind,
        options: [createChoiceOption(freshKey())],
      };
    case 'condition':
      return { ...base, kind, conditions: [] };
    case 'set-variable':
      return { ...base, kind, flag: '', value: true };
    case 'give-item':
      return { ...base, kind, itemId: '' };
    case 'remove-item':
      return { ...base, kind, itemId: '' };
    case 'play-animation':
      return { ...base, kind, characterId: null, animation: '' };
    case 'play-sound':
      return { ...base, kind, sound: '' };
    case 'trigger-event':
      return { ...base, kind, event: '' };
    case 'change-scene':
      return { ...base, kind, sceneId: '', entryPoint: null };
    case 'end':
      return { ...base, kind };
  }
}

/** Creates a choice option with a fresh id and the given text key. */
export function createChoiceOption(textKey: string): ChoiceOption {
  return {
    id: createId(),
    textKey,
    conditions: [],
    hidden: false,
    once: false,
  };
}

/** Creates a dialogue with a single Start node (ready for the editor). */
export function createDialogue(name: string): Dialogue {
  const start = createDialogueNode('start', { x: 0, y: 0 });
  return {
    id: createId(),
    name: name.trim() || 'New Dialogue',
    description: '',
    startNodeId: start.id,
    nodes: [start],
    edges: [],
    localization: createLocalization(),
  };
}

export function createDialogueEdge(
  source: string,
  target: string,
  sourceHandle: string | null = null,
): DialogueEdge {
  return { id: createId(), source, sourceHandle, target };
}

/**
 * Returns a copy of the dialogue with `texts[locale][key]` set to `text`.
 * The locale is added to the locale list when missing.
 */
export function withDialogueText(
  dialogue: Dialogue,
  locale: string,
  key: string,
  text: string,
): Dialogue {
  const loc = dialogue.localization;
  const locales = loc.locales.includes(locale) ? loc.locales : [...loc.locales, locale];
  return {
    ...dialogue,
    localization: {
      ...loc,
      locales,
      texts: {
        ...loc.texts,
        [locale]: { ...(loc.texts[locale] ?? {}), [key]: text },
      },
    },
  };
}

/** Returns a copy with the locale registered (empty text table). */
export function withDialogueLocale(dialogue: Dialogue, locale: string): Dialogue {
  const loc = dialogue.localization;
  if (loc.locales.includes(locale)) return dialogue;
  return {
    ...dialogue,
    localization: {
      ...loc,
      locales: [...loc.locales, locale],
      texts: { ...loc.texts, [locale]: loc.texts[locale] ?? {} },
    },
  };
}

/**
 * Resolves a text key for a locale: exact locale → dialogue default
 * locale → the key itself (so missing translations are visible, not blank).
 */
export function resolveDialogueText(dialogue: Dialogue, locale: string, key: string): string {
  const loc = dialogue.localization;
  const exact = loc.texts[locale]?.[key];
  if (exact !== undefined && exact !== '') return exact;
  const fallback = loc.texts[loc.defaultLocale]?.[key];
  if (fallback !== undefined && fallback !== '') return fallback;
  return exact ?? fallback ?? key;
}
