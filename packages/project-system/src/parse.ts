import { AppError, err } from '@am-adventure/core';
import type { Result } from '@am-adventure/core';
import { migrateProject } from './migrate.js';
import { ProjectSchema } from './schema.js';
import type { Project } from './schema.js';

/** Parses `project.json` text into a validated, migrated {@link Project}. */
export function parseProjectJson(text: string): Result<Project> {
  if (!text.trim()) {
    return err(new AppError('INVALID_PROJECT', 'Project file is empty'));
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (cause) {
    return err(new AppError('INVALID_JSON', 'Project file is not valid JSON', cause));
  }
  return migrateProject(parsed);
}

/**
 * Serializes a project to pretty `project.json` text.
 * The document is validated first so we never write a broken file to disk.
 */
export function serializeProject(project: Project): Result<string> {
  const validated = ProjectSchema.safeParse(project);
  if (!validated.success) {
    const details = validated.error.issues
      .map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`)
      .join('; ');
    return err(
      new AppError(
        'SCHEMA_VALIDATION_FAILED',
        `Refusing to save invalid project: ${details}`,
        validated.error,
      ),
    );
  }
  return errOrValue(JSON.stringify(validated.data, null, 2) + '\n');
}

function errOrValue(text: string): Result<string> {
  // Small helper kept explicit so serializeProject reads as a Result pipeline.
  return { ok: true, value: text };
}
