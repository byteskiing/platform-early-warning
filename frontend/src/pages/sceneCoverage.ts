import type {
  ImportRequirement, SceneTemplateCoverage, SceneTemplateMatch,
} from '../providers/generated/early-warning-api-client';

export function selectedTemplateCoverage(required: string[] | null | undefined, match?: SceneTemplateMatch) {
  if (!required || !match || match.error || !match.missingParameterKeys) return undefined;
  return {
    total: required.length,
    covered: required.length - match.missingParameterKeys.length,
    missing: match.missingParameterKeys,
    bound: match.boundCount,
  };
}

export function uniqueCompleteTemplate(coverage?: SceneTemplateCoverage) {
  if (!coverage?.requiredParameterKeys?.length || !coverage.templates?.length) return undefined;
  if (coverage.templates.some((match) => match.error || !match.missingParameterKeys)) return undefined;
  const complete = coverage.templates.filter((match) => match.missingParameterKeys?.length === 0);
  return complete.length === 1 ? complete[0].templateId : undefined;
}

export function publishedCoverage(rows: ImportRequirement[], assetId?: number, templateId?: number | null) {
  if (!assetId || !templateId || !rows.length || rows.some((row) =>
    !row.parameterKey || row.assetId !== assetId || row.templateId !== templateId ||
    !['bound', 'unbound', 'parameter_missing', 'tag_inactive', 'tag_missing'].includes(row.status ?? ''))) {
    return undefined;
  }
  const missing = rows.filter((row) => row.status === 'parameter_missing').map((row) => row.parameterKey!);
  return {
    total: rows.length,
    covered: rows.length - missing.length,
    missing,
    bound: rows.filter((row) => row.status === 'bound').length,
  };
}
