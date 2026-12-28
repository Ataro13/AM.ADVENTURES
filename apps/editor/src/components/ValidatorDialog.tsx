import { useMemo } from 'react';
import { Button, XIcon } from '@am-adventure/ui-components';
import { summarizeValidation, validateProjectDetailed } from '@am-adventure/project-system';
import type { Project, ProjectValidationIssue } from '@am-adventure/project-system';
import { useEditorStore } from '../store/editorStore.js';

/**
 * Project validator panel (Block 6): semantic issues (missing
 * translations, audio gaps, VL graph problems, unreachable scenes…)
 * with one-click navigation to the offending resource where possible.
 */

function navigate(issue: ProjectValidationIssue, onClose: () => void): void {
  const store = useEditorStore.getState();
  if (issue.sceneId) store.selectScene(issue.sceneId);
  if (issue.sceneId && issue.hotspotId) store.selectHotspot(issue.hotspotId);
  if (issue.dialogueId) store.openDialogueEditor(issue.dialogueId);
  else if (issue.questId) store.openQuestEditor(issue.questId);
  else if (issue.graphId) store.openVisualGraphEditor(issue.graphId);
  onClose();
}

export function ValidatorDialog({ project, onClose }: { project: Project; onClose: () => void }) {
  const issues = useMemo(() => validateProjectDetailed(project), [project]);
  const summary = useMemo(() => summarizeValidation(issues), [issues]);

  return (
    <div className="validator__backdrop" role="presentation">
      <div className="validator" role="dialog" aria-label="Project validator">
        <div className="validator__header">
          <span className="validator__title">
            Project Validator — {summary.errors} error{summary.errors === 1 ? '' : 's'} ·{' '}
            {summary.warnings} warning{summary.warnings === 1 ? '' : 's'} · {summary.infos} info
          </span>
          <button
            type="button"
            className="validator__close"
            onClick={onClose}
            aria-label="Close project validator"
            title="Close"
          >
            <XIcon width={14} height={14} />
          </button>
        </div>
        {issues.length === 0 ? (
          <p className="validator__empty">No issues found. The project is clean.</p>
        ) : (
          <ul className="validator__list">
            {issues.map((issue, index) => {
              const navigable = Boolean(
                issue.sceneId || issue.dialogueId || issue.graphId || issue.questId,
              );
              return (
                <li key={`${issue.code}-${index}`} className="validator__row">
                  <span className={`validator__severity validator__severity--${issue.severity}`}>
                    {issue.severity}
                  </span>
                  <span className="validator__message">{issue.message}</span>
                  <span className="validator__code">{issue.code}</span>
                  {navigable ? (
                    <Button small variant="ghost" onClick={() => navigate(issue, onClose)}>
                      Go to
                    </Button>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
