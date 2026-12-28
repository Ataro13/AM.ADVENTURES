import { Button, TrashIcon, XIcon } from '@am-adventure/ui-components';
import type { InteractionCondition } from '@am-adventure/interaction-system';
import type { ItemCombination } from '@am-adventure/inventory-system';
import { useEditorStore } from '../store/editorStore.js';

/**
 * Combination Editor dialog (Phase 05): visual recipe editor — input items
 * (+ result preview), result item, consume/keep toggle, conditions,
 * success/failure lines and alternative conditioned results. Edits go
 * through `updateCombination` (undoable, autosaved).
 */

interface CombinationEditorProps {
  combinationId: string;
  onClose(): void;
}

function ConditionRows({
  conditions,
  onChange,
}: {
  conditions: InteractionCondition[];
  onChange(conditions: InteractionCondition[]): void;
}) {
  const patchAt = (index: number, condition: InteractionCondition) =>
    onChange(conditions.map((c, i) => (i === index ? condition : c)));
  return (
    <div>
      {conditions.map((condition, index) => (
        <div key={index} className="interaction-row">
          <select
            value={condition.kind}
            aria-label="Condition kind"
            onChange={(event) => {
              const kind = event.target.value as InteractionCondition['kind'];
              const base =
                kind === 'state-is' || kind === 'state-not'
                  ? { kind, targetId: '', state: '' }
                  : kind === 'flag'
                    ? { kind, flag: '', value: true }
                    : { kind: 'always' as const };
              patchAt(index, base as InteractionCondition);
            }}
          >
            <option value="always">Always</option>
            <option value="state-is">State is</option>
            <option value="state-not">State is not</option>
            <option value="flag">Story flag</option>
          </select>
          {(condition.kind === 'state-is' || condition.kind === 'state-not') && (
            <>
              <input
                type="text"
                value={condition.targetId}
                placeholder="object id"
                aria-label="Condition target id"
                onChange={(event) => patchAt(index, { ...condition, targetId: event.target.value })}
              />
              <input
                type="text"
                value={condition.state}
                placeholder="state"
                aria-label="Condition state"
                onChange={(event) => patchAt(index, { ...condition, state: event.target.value })}
              />
            </>
          )}
          {condition.kind === 'flag' && (
            <>
              <input
                type="text"
                value={condition.flag}
                placeholder="flag name"
                aria-label="Condition flag"
                onChange={(event) => patchAt(index, { ...condition, flag: event.target.value })}
              />
              <label className="field field--checkbox">
                <input
                  type="checkbox"
                  checked={condition.value}
                  onChange={(event) =>
                    patchAt(index, { ...condition, value: event.target.checked })
                  }
                />
                <span>true</span>
              </label>
            </>
          )}
          <button
            type="button"
            className="explorer__icon-button combination-add-btn"
            title="Remove condition"
            aria-label="Remove condition"
            onClick={() => onChange(conditions.filter((_, i) => i !== index))}
          >
            <TrashIcon width={13} height={13} />
          </button>
        </div>
      ))}
      <button
        type="button"
        className="explorer__icon-button combination-add-btn"
        title="Add condition"
        aria-label="Add condition"
        onClick={() => onChange([...conditions, { kind: 'always' }])}
      >
        + Condition
      </button>
    </div>
  );
}

export function CombinationEditor({ combinationId, onClose }: CombinationEditorProps) {
  const combination = useEditorStore((s) =>
    s.project?.combinations.find((c) => c.id === combinationId),
  );
  const items = useEditorStore((s) => s.project?.items ?? []);

  if (!combination) {
    return null;
  }

  const patch = (partial: Partial<ItemCombination>) =>
    useEditorStore.getState().updateCombination(combinationId, partial);

  const nameOf = (id: string | null) =>
    id === null ? '(nothing)' : (items.find((i) => i.id === id)?.name ?? id);

  const itemOptions = (allowNone: boolean) => (
    <>
      {allowNone && <option value="">— no result (effect only) —</option>}
      {!allowNone && <option value="">— choose item —</option>}
      {items.map((item) => (
        <option key={item.id} value={item.id}>
          {item.name}
        </option>
      ))}
    </>
  );

  return (
    <div
      className="char-editor-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Combination editor"
    >
      <div className="char-editor">
        <div className="char-editor__header">
          <label className="field char-editor__name-field">
            <span>Combination name (optional)</span>
            <input
              type="text"
              value={combination.name}
              placeholder="e.g. Knot the grappling hook"
              onChange={(event) => patch({ name: event.target.value })}
            />
          </label>
          <span className="field__readonly field__readonly--mono" title={combination.id}>
            {combination.id}
          </span>
          <button
            type="button"
            className="explorer__icon-button combination-add-btn"
            onClick={onClose}
            title="Close combination editor"
            aria-label="Close combination editor"
          >
            <XIcon width={16} height={16} />
          </button>
        </div>

        <div className="char-editor__body">
          <div className="char-editor__col">
            <section className="char-card" aria-label="Combination preview">
              <h3>Recipe preview</h3>
              <div className="combination-preview">
                {combination.inputs.length === 0 ? (
                  <span className="combination-preview__empty">no inputs yet</span>
                ) : (
                  combination.inputs.map((inputId, i) => (
                    <span key={i} className="combination-preview__chip">
                      {i > 0 && <span className="combination-preview__op">+</span>}
                      {nameOf(inputId)}
                    </span>
                  ))
                )}
                <span className="combination-preview__op">=</span>
                <span className="combination-preview__chip combination-preview__chip--result">
                  {nameOf(combination.resultItemId)}
                </span>
              </div>
              <p className="inspector__hint">
                {combination.consumeInputs
                  ? 'Inputs are consumed on success.'
                  : 'Inputs stay in the inventory after combining.'}
              </p>
            </section>

            <section className="char-card" aria-label="Combination inputs">
              <h3>Input items (all must be carried)</h3>
              {combination.inputs.map((inputId, index) => (
                <div key={index} className="interaction-row">
                  <select
                    value={inputId}
                    aria-label={`Input item ${index + 1}`}
                    onChange={(event) => {
                      const inputs = [...combination.inputs];
                      inputs[index] = event.target.value;
                      patch({ inputs });
                    }}
                  >
                    {itemOptions(false)}
                  </select>
                  <button
                    type="button"
                    className="explorer__icon-button combination-add-btn"
                    title="Remove input"
                    aria-label={`Remove input ${index + 1}`}
                    disabled={combination.inputs.length <= 1}
                    onClick={() =>
                      patch({
                        inputs: combination.inputs.filter((_, i) => i !== index),
                      })
                    }
                  >
                    <TrashIcon width={13} height={13} />
                  </button>
                </div>
              ))}
              <button
                type="button"
                className="explorer__icon-button combination-add-btn"
                title="Add input item"
                aria-label="Add input item"
                disabled={combination.inputs.length >= 6 || items.length === 0}
                onClick={() => {
                  const first = items[0];
                  if (first) patch({ inputs: [...combination.inputs, first.id] });
                }}
              >
                + Input item
              </button>
              <label className="field">
                <span>Result item</span>
                <select
                  value={combination.resultItemId ?? ''}
                  aria-label="Result item"
                  onChange={(event) => patch({ resultItemId: event.target.value || null })}
                >
                  {itemOptions(true)}
                </select>
              </label>
              <label className="field field--checkbox">
                <input
                  type="checkbox"
                  checked={combination.consumeInputs}
                  onChange={(event) => patch({ consumeInputs: event.target.checked })}
                />
                <span>Consume input items on success</span>
              </label>
            </section>
          </div>

          <div className="char-editor__col char-editor__col--wide">
            <section className="char-card" aria-label="Combination conditions">
              <h3>Conditions for the main result</h3>
              <ConditionRows
                conditions={combination.conditions}
                onChange={(conditions) => patch({ conditions })}
              />
              <label className="field">
                <span>Success line (player says)</span>
                <input
                  type="text"
                  value={combination.successLine}
                  onChange={(event) => patch({ successLine: event.target.value })}
                />
              </label>
              <label className="field">
                <span>Failure line (inputs match, conditions fail)</span>
                <input
                  type="text"
                  value={combination.failureLine}
                  onChange={(event) => patch({ failureLine: event.target.value })}
                />
              </label>
            </section>

            <section className="char-card" aria-label="Alternative results">
              <h3>Alternative results (checked first, in order)</h3>
              {combination.alternativeResults.map((alternative, index) => (
                <div key={index} className="combination-alternative">
                  <div className="interaction-row">
                    <select
                      value={alternative.resultItemId ?? ''}
                      aria-label={`Alternative result ${index + 1}`}
                      onChange={(event) => {
                        const next = [...combination.alternativeResults];
                        next[index] = {
                          ...alternative,
                          resultItemId: event.target.value || null,
                        };
                        patch({ alternativeResults: next });
                      }}
                    >
                      {itemOptions(true)}
                    </select>
                    <button
                      type="button"
                      className="explorer__icon-button combination-add-btn"
                      title="Remove alternative"
                      aria-label={`Remove alternative ${index + 1}`}
                      onClick={() =>
                        patch({
                          alternativeResults: combination.alternativeResults.filter(
                            (_, i) => i !== index,
                          ),
                        })
                      }
                    >
                      <TrashIcon width={13} height={13} />
                    </button>
                  </div>
                  <ConditionRows
                    conditions={alternative.conditions}
                    onChange={(conditions) => {
                      const next = [...combination.alternativeResults];
                      next[index] = { ...alternative, conditions };
                      patch({ alternativeResults: next });
                    }}
                  />
                </div>
              ))}
              <button
                type="button"
                className="explorer__icon-button combination-add-btn"
                title="Add alternative result"
                aria-label="Add alternative result"
                onClick={() =>
                  patch({
                    alternativeResults: [
                      ...combination.alternativeResults,
                      { resultItemId: null, conditions: [] },
                    ],
                  })
                }
              >
                + Alternative result
              </button>
            </section>

            <section className="char-card" aria-label="Combination danger zone">
              <h3>Danger zone</h3>
              <Button
                variant="danger"
                onClick={() => {
                  useEditorStore.getState().deleteCombination(combinationId);
                  onClose();
                }}
              >
                <TrashIcon width={13} height={13} /> Delete combination
              </Button>
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
