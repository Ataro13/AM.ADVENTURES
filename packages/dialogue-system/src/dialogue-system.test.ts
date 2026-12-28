import { describe, expect, it } from 'vitest';
import {
  createDialogue,
  createDialogueEdge,
  createDialogueNode,
  resolveDialogueText,
  withDialogueText,
} from './defaults.js';
import { createDialogueSession, stepDialogue, type DialogueHostContext } from './evaluate.js';
import { DialogueSchema, type Dialogue, type DialogueNode } from './schema.js';

function hostWith(counts: Record<string, number> = {}): DialogueHostContext {
  return {
    states: {},
    flags: {},
    countItem: (itemId) => counts[itemId] ?? 0,
  };
}

function lineNode(
  dialogue: Dialogue,
  text: string,
  characterId: string | null = 'char_bram',
): { node: DialogueNode; dialogue: Dialogue } {
  const node = createDialogueNode('line', { x: 0, y: 0 }, dialogue);
  if (node.kind !== 'line') throw new Error('expected line node');
  node.characterId = characterId;
  return { node, dialogue: withDialogueText(dialogue, 'en', node.textKey, text) };
}

/** Builds the demo-like graph: greeting → choice(advice/rope/door) → condition → end. */
function buildGraph() {
  let dialogue = createDialogue('Test chat');
  const start = dialogue.nodes[0]!;
  const l1 = lineNode(dialogue, 'Hello.');
  dialogue = l1.dialogue;

  const choice = createDialogueNode('choice', { x: 0, y: 0 }, dialogue);
  if (choice.kind !== 'choice') throw new Error('expected choice');
  dialogue = withDialogueText(dialogue, 'en', choice.options[0]!.textKey, 'Advice?');
  const optAdvice = choice.options[0]!.id;
  const ropeKey = 'text_rope_option';
  const optRope = 'opt_rope';
  const optDoor = 'opt_door';
  const doorKey = 'text_door_option';
  dialogue = withDialogueText(dialogue, 'en', ropeKey, 'Show rope');
  dialogue = withDialogueText(dialogue, 'en', doorKey, 'Door?');
  choice.options.push(
    {
      id: optRope,
      textKey: ropeKey,
      conditions: [{ kind: 'has-item', itemId: 'item_rope', quantity: 1 }],
      hidden: true,
      once: false,
    },
    {
      id: optDoor,
      textKey: doorKey,
      conditions: [{ kind: 'flag', flag: 'never_set', value: true }],
      hidden: false,
      once: false,
    },
  );

  const lAdvice = lineNode(dialogue, 'Knot them together.');
  dialogue = lAdvice.dialogue;
  const lRope = lineNode(dialogue, 'Fine rope.');
  dialogue = lRope.dialogue;
  const lDoor = lineNode(dialogue, 'It sticks.');
  dialogue = lDoor.dialogue;
  const lYes = lineNode(dialogue, 'That knot will hold.');
  dialogue = lYes.dialogue;
  const lNo = lineNode(dialogue, 'Bring the finished hook.');
  dialogue = lNo.dialogue;

  const cond = createDialogueNode('condition', { x: 0, y: 0 });
  if (cond.kind !== 'condition') throw new Error('expected condition');
  cond.conditions = [{ kind: 'has-item', itemId: 'item_grappling', quantity: 1 }];

  const end = createDialogueNode('end', { x: 0, y: 0 });

  dialogue = {
    ...dialogue,
    nodes: [
      start,
      l1.node,
      choice,
      lAdvice.node,
      lRope.node,
      lDoor.node,
      cond,
      lYes.node,
      lNo.node,
      end,
    ],
    edges: [
      createDialogueEdge(start.id, l1.node.id),
      createDialogueEdge(l1.node.id, choice.id),
      createDialogueEdge(choice.id, lAdvice.node.id, optAdvice),
      createDialogueEdge(choice.id, lRope.node.id, optRope),
      createDialogueEdge(choice.id, lDoor.node.id, optDoor),
      createDialogueEdge(lAdvice.node.id, cond.id),
      createDialogueEdge(cond.id, lYes.node.id, 'true'),
      createDialogueEdge(cond.id, lNo.node.id, 'false'),
      createDialogueEdge(lRope.node.id, end.id),
      createDialogueEdge(lDoor.node.id, end.id),
      createDialogueEdge(lYes.node.id, end.id),
      createDialogueEdge(lNo.node.id, end.id),
    ],
  };
  return { dialogue, optAdvice, optRope, optDoor, l1: l1.node };
}

describe('dialogue executor — happy path', () => {
  it('walks greeting → choices → advice → condition branch → end', () => {
    const { dialogue, optAdvice, optDoor } = buildGraph();
    let session = createDialogueSession(dialogue);

    let step = stepDialogue(dialogue, session, { type: 'start' }, hostWith(), 'en');
    session = step.session;
    expect(step.effects).toHaveLength(1);
    expect(step.effects[0]).toMatchObject({ type: 'line', text: 'Hello.' });
    expect(session.waiting).toBe('line');

    step = stepDialogue(dialogue, session, { type: 'advance' }, hostWith(), 'en');
    session = step.session;
    expect(step.effects).toHaveLength(1);
    const choices = step.effects[0];
    if (choices?.type !== 'choices') throw new Error('expected choices effect');
    // Rope option is hidden without the rope; door option shown but disabled.
    expect(choices.options.map((o) => o.id)).toEqual([optAdvice, optDoor]);
    expect(choices.options[0]).toMatchObject({ text: 'Advice?', enabled: true });
    expect(choices.options[1]).toMatchObject({ text: 'Door?', enabled: false });

    // Disabled option cannot be chosen.
    const blocked = stepDialogue(
      dialogue,
      session,
      { type: 'choose', optionId: optDoor },
      hostWith(),
      'en',
    );
    expect(blocked.effects).toEqual([]);
    expect(blocked.session.waiting).toBe('choice');

    step = stepDialogue(
      dialogue,
      session,
      { type: 'choose', optionId: optAdvice },
      hostWith(),
      'en',
    );
    session = step.session;
    expect(step.effects[0]).toMatchObject({ type: 'line', text: 'Knot them together.' });

    step = stepDialogue(dialogue, session, { type: 'advance' }, hostWith(), 'en');
    session = step.session;
    // No grappling hook carried → condition false branch.
    expect(step.effects[0]).toMatchObject({ type: 'line', text: 'Bring the finished hook.' });

    step = stepDialogue(dialogue, session, { type: 'advance' }, hostWith(), 'en');
    expect(step.effects).toEqual([{ type: 'end', dialogueId: dialogue.id }]);
    expect(step.session.ended).toBe(true);
  });

  it('reveals the hidden rope option when the rope is carried', () => {
    const { dialogue, optRope } = buildGraph();
    const host = hostWith({ item_rope: 1 });
    let session = createDialogueSession(dialogue);
    session = stepDialogue(dialogue, session, { type: 'start' }, host, 'en').session;
    const step = stepDialogue(dialogue, session, { type: 'advance' }, host, 'en');
    session = step.session;
    const choices = step.effects[0];
    if (choices?.type !== 'choices') throw new Error('expected choices effect');
    expect(choices.options.map((o) => o.id)).toContain(optRope);

    const chosen = stepDialogue(
      dialogue,
      session,
      { type: 'choose', optionId: optRope },
      host,
      'en',
    );
    expect(chosen.effects[0]).toMatchObject({ type: 'line', text: 'Fine rope.' });
  });

  it('takes the condition true branch when the grappling hook is carried', () => {
    const { dialogue, optAdvice } = buildGraph();
    const host = hostWith({ item_grappling: 1 });
    let session = createDialogueSession(dialogue);
    session = stepDialogue(dialogue, session, { type: 'start' }, host, 'en').session;
    session = stepDialogue(dialogue, session, { type: 'advance' }, host, 'en').session;
    session = stepDialogue(
      dialogue,
      session,
      { type: 'choose', optionId: optAdvice },
      host,
      'en',
    ).session;
    const step = stepDialogue(dialogue, session, { type: 'advance' }, host, 'en');
    expect(step.effects[0]).toMatchObject({ type: 'line', text: 'That knot will hold.' });
  });
});

describe('dialogue executor — actions and overlays', () => {
  it('applies give-item/set-variable to the overlay before later conditions', () => {
    let dialogue = createDialogue('Actions');
    const start = dialogue.nodes[0]!;
    const give = createDialogueNode('give-item', { x: 0, y: 0 });
    if (give.kind !== 'give-item') throw new Error('give node');
    give.itemId = 'item_rope';
    const setVar = createDialogueNode('set-variable', { x: 0, y: 0 });
    if (setVar.kind !== 'set-variable') throw new Error('set-variable node');
    setVar.flag = 'met';
    const cond = createDialogueNode('condition', { x: 0, y: 0 });
    if (cond.kind !== 'condition') throw new Error('condition node');
    cond.conditions = [
      { kind: 'has-item', itemId: 'item_rope', quantity: 1 },
      { kind: 'flag', flag: 'met', value: true },
    ];
    const yes = lineNode(dialogue, 'Both true.');
    dialogue = yes.dialogue;
    const no = lineNode(dialogue, 'Nope.');
    dialogue = no.dialogue;
    const end = createDialogueNode('end', { x: 0, y: 0 });
    dialogue = {
      ...dialogue,
      nodes: [start, give, setVar, cond, yes.node, no.node, end],
      edges: [
        createDialogueEdge(start.id, give.id),
        createDialogueEdge(give.id, setVar.id),
        createDialogueEdge(setVar.id, cond.id),
        createDialogueEdge(cond.id, yes.node.id, 'true'),
        createDialogueEdge(cond.id, no.node.id, 'false'),
        createDialogueEdge(yes.node.id, end.id),
        createDialogueEdge(no.node.id, end.id),
      ],
    };

    const session = createDialogueSession(dialogue);
    const step = stepDialogue(dialogue, session, { type: 'start' }, hostWith(), 'en');
    expect(step.effects).toEqual([
      { type: 'give-item', itemId: 'item_rope' },
      { type: 'set-flag', flag: 'met', value: true },
      expect.objectContaining({ type: 'line', text: 'Both true.' }),
    ]);
  });

  it('skips lines whose conditions fail and ends on change-scene', () => {
    let dialogue = createDialogue('Skip + scene');
    const start = dialogue.nodes[0]!;
    const hidden = lineNode(dialogue, 'Never shown.');
    dialogue = hidden.dialogue;
    if (hidden.node.kind !== 'line') throw new Error('line node');
    hidden.node.conditions = [{ kind: 'flag', flag: 'absent', value: true }];
    const change = createDialogueNode('change-scene', { x: 0, y: 0 });
    if (change.kind !== 'change-scene') throw new Error('change-scene node');
    change.sceneId = 'scene_x';
    dialogue = {
      ...dialogue,
      nodes: [start, hidden.node, change],
      edges: [
        createDialogueEdge(start.id, hidden.node.id),
        createDialogueEdge(hidden.node.id, change.id),
      ],
    };
    const step = stepDialogue(
      dialogue,
      createDialogueSession(dialogue),
      { type: 'start' },
      hostWith(),
      'en',
    );
    expect(step.effects).toEqual([
      { type: 'change-scene', sceneId: 'scene_x', entryPoint: null },
      { type: 'end', dialogueId: dialogue.id },
    ]);
    expect(step.session.ended).toBe(true);
  });

  it('removes once-options after they are chosen (repeatable dialogues)', () => {
    let dialogue = createDialogue('Once');
    const start = dialogue.nodes[0]!;
    const choice = createDialogueNode('choice', { x: 0, y: 0 }, dialogue);
    if (choice.kind !== 'choice') throw new Error('choice node');
    dialogue = withDialogueText(dialogue, 'en', choice.options[0]!.textKey, 'Ask once');
    choice.options[0]!.once = true;
    const onceId = choice.options[0]!.id;
    const line = lineNode(dialogue, 'Answered.');
    dialogue = line.dialogue;
    const end = createDialogueNode('end', { x: 0, y: 0 });
    dialogue = {
      ...dialogue,
      nodes: [start, choice, line.node, end],
      edges: [
        createDialogueEdge(start.id, choice.id),
        createDialogueEdge(choice.id, line.node.id, onceId),
        createDialogueEdge(line.node.id, choice.id),
        createDialogueEdge(choice.id, end.id),
      ],
    };
    const host = hostWith();
    let session = createDialogueSession(dialogue);
    session = stepDialogue(dialogue, session, { type: 'start' }, host, 'en').session;
    expect(session.waiting).toBe('choice');
    session = stepDialogue(
      dialogue,
      session,
      { type: 'choose', optionId: onceId },
      host,
      'en',
    ).session;
    const second = stepDialogue(dialogue, session, { type: 'advance' }, host, 'en');
    // The once option is gone; only the fallthrough... no fallthrough here is
    // an edge to End (handle null) — wait, choice has one option left (none),
    // so it takes fallthrough to End.
    expect(second.effects).toEqual([{ type: 'end', dialogueId: dialogue.id }]);
  });
});

describe('dialogue schema + localization', () => {
  it('resolves text with locale → default → key fallback', () => {
    let dialogue = createDialogue('Loc');
    dialogue = withDialogueText(dialogue, 'en', 'k1', 'Hello');
    dialogue = withDialogueText(dialogue, 'fr', 'k1', 'Bonjour');
    dialogue = withDialogueText(dialogue, 'fr', 'k2', 'Seulement FR');
    expect(resolveDialogueText(dialogue, 'fr', 'k1')).toBe('Bonjour');
    expect(resolveDialogueText(dialogue, 'fr', 'k_missing')).toBe('k_missing');
    expect(resolveDialogueText(dialogue, 'de', 'k1')).toBe('Hello');
    expect(DialogueSchema.parse(dialogue)).toBeTruthy();
  });

  it('rejects duplicate nodes and dangling edges', () => {
    const { dialogue } = buildGraph();
    const dup: Dialogue = {
      ...dialogue,
      nodes: [...dialogue.nodes, dialogue.nodes[1]!],
    };
    expect(DialogueSchema.safeParse(dup).success).toBe(false);

    const dangling: Dialogue = {
      ...dialogue,
      edges: [
        ...dialogue.edges,
        { id: 'e_x', source: 'nope', sourceHandle: null, target: 'also_nope' },
      ],
    };
    expect(DialogueSchema.safeParse(dangling).success).toBe(false);

    const badStart: Dialogue = { ...dialogue, startNodeId: 'missing_node' };
    expect(DialogueSchema.safeParse(badStart).success).toBe(false);
  });
});
