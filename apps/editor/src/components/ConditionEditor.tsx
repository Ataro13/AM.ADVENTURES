import { useState } from 'react';
import { Button, PlusIcon, TrashIcon } from '@am-adventure/ui-components';
import type { InteractionCondition } from '@am-adventure/interaction-system';

/**
 * Shared condition-list editor (Phase 06): edits the `InteractionCondition[]`
 * used by dialogue line/choice/condition nodes. Every change goes through
 * `onChange` so the caller can commit it (undoable + autosaved).
 */

const CONDITION_KINDS: Array<{ kind: InteractionCondition['kind']; label: string }> = [
  { kind: 'always', label: 'Always' },
  { kind: 'state-is', label: 'State is' },
  { kind: 'state-not', label: 'State is not' },
  { kind: 'flag', label: 'Story flag' },
  { kind: 'has-item', label: 'Has item' },
];

function defaultCondition(kind: InteractionCondition['kind']): InteractionCondition {
  switch (kind) {
    case 'state-is':
      return { kind, targetId: '', state: '' };
    case 'state-not':
      return { kind, targetId: '', state: '' };
    case 'flag':
      return { kind, flag: '', value: true };
    case 'has-item':
      return { kind, itemId: '', quantity: 1 };
    case 'always':
      return { kind: 'always' };
  }
}

interface ConditionEditorProps {
  conditions: InteractionCondition[];
  items: Array<{ id: string; name: string }>;
  onChange(next: InteractionCondition[]): void;
}

export function ConditionEditor({ conditions, items, onChange }: ConditionEditorProps) {
  const [newKind, setNewKind] = useState<InteractionCondition['kind']>('flag');

  const patchAt = (index: number, condition: InteractionCondition) => {
    const next = [...conditions];
    next[index] = condition;
    onChange(next);
  };

  return (
    <div className="condition-editor">
      {conditions.length > 0 ? (
        <ul className="condition-editor__list">
          {conditions.map((condition, index) => (
            <li key={index} className="condition-editor__row">
              <select
                value={condition.kind}
                aria-label="Condition kind"
                onChange={(event) =>
                  patchAt(
                    index,
                    defaultCondition(event.target.value as InteractionCondition['kind']),
                  )
                }
              >
                {CONDITION_KINDS.map((k) => (
                  <option key={k.kind} value={k.kind}>
                    {k.label}
                  </option>
                ))}
              </select>
              {condition.kind === 'state-is' || condition.kind === 'state-not' ? (
                <>
                  <input
                    type="text"
                    value={condition.targetId}
                    placeholder="target id"
                    aria-label="Condition target id"
                    onChange={(event) =>
                      patchAt(index, { ...condition, targetId: event.target.value })
                    }
                  />
                  <input
                    type="text"
                    value={condition.state}
                    placeholder="state"
                    aria-label="Condition state"
                    onChange={(event) =>
                      patchAt(index, { ...condition, state: event.target.value })
                    }
                  />
                </>
              ) : condition.kind === 'flag' ? (
                <>
                  <input
                    type="text"
                    value={condition.flag}
                    placeholder="flag name"
                    aria-label="Flag name"
                    onChange={(event) => patchAt(index, { ...condition, flag: event.target.value })}
                  />
                  <label className="field field--checkbox">
                    <input
                      type="checkbox"
                      checked={condition.value}
                      aria-label="Flag value"
                      onChange={(event) =>
                        patchAt(index, { ...condition, value: event.target.checked })
                      }
                    />
                    <span>is true</span>
                  </label>
                </>
              ) : condition.kind === 'has-item' ? (
                <>
                  <select
                    value={condition.itemId}
                    aria-label="Condition item"
                    onChange={(event) =>
                      patchAt(index, { ...condition, itemId: event.target.value })
                    }
                  >
                    <option value="">— item —</option>
                    {items.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={1}
                    max={999}
                    value={condition.quantity}
                    aria-label="Condition quantity"
                    onChange={(event) => {
                      const value = Math.max(1, Math.floor(Number(event.target.value) || 1));
                      patchAt(index, { ...condition, quantity: value });
                    }}
                  />
                </>
              ) : null}
              <button
                type="button"
                className="explorer__icon-button"
                title="Remove condition"
                aria-label="Remove condition"
                onClick={() => onChange(conditions.filter((_, i) => i !== index))}
              >
                <TrashIcon width={13} height={13} />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="condition-editor__empty">No conditions — always applies.</p>
      )}
      <div className="condition-editor__add">
        <select
          value={newKind}
          aria-label="New condition kind"
          onChange={(event) => setNewKind(event.target.value as InteractionCondition['kind'])}
        >
          {CONDITION_KINDS.map((k) => (
            <option key={k.kind} value={k.kind}>
              {k.label}
            </option>
          ))}
        </select>
        <Button
          small
          variant="ghost"
          aria-label="Add condition"
          onClick={() => {
            const base = defaultCondition(newKind);
            const filled =
              base.kind === 'has-item' ? { ...base, itemId: items[0]?.id ?? '' } : base;
            onChange([...conditions, filled]);
          }}
        >
          <PlusIcon width={12} height={12} /> Condition
        </Button>
      </div>
    </div>
  );
}
