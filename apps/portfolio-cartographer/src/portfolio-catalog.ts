import { createHash } from 'node:crypto';

import {
  PORTFOLIO_CATALOG_COUNTS,
  PORTFOLIO_CATALOG_DIGEST as SHARED_PORTFOLIO_CATALOG_DIGEST,
  PORTFOLIO_CLASSIFICATION_DIGEST as SHARED_CLASSIFICATION_DIGEST,
  PORTFOLIO_REVIEWED_CATALOG_VERSIONS,
} from '../../../shared/portfolio-catalog-authority.ts';
import {
  PORTFOLIO_DISPLAY_CATALOG_DIGEST as EXPECTED_PORTFOLIO_DISPLAY_CATALOG_DIGEST,
  PORTFOLIO_DISPLAY_CATALOG_COUNTS,
  PORTFOLIO_DISPLAY_PROPOSAL,
  PORTFOLIO_DISPLAY_PROPOSAL_PROGRAMS,
  PORTFOLIO_DISPLAY_PROPOSAL_SAPLINGS,
} from '../../../shared/portfolio-catalog-display-proposal.ts';

import {
  RAW_CLASSIFICATION_REVIEW,
  RAW_HISTORICAL_PRODUCTS,
  RAW_OPERATIONAL_GAP_WORK_IDS,
  RAW_PROGRAMS,
  RAW_SAPLINGS,
} from './portfolio-catalog-data.ts';

export const PORTFOLIO_CLASSIFICATION_DIGEST = SHARED_CLASSIFICATION_DIGEST;

export const PORTFOLIO_CATALOG_DIGEST = SHARED_PORTFOLIO_CATALOG_DIGEST;
const CANONICAL_ID = /^(?:sapling|branch|program|historical-product|review):[a-z0-9]+(?:-[a-z0-9]+)*$/;
const WORK_ID = /^(?:sapling|branch|program):[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SHA256 = /^sha256:[0-9a-f]{64}$/;
const ABSOLUTE_PATH = /^(?:\/|[A-Za-z]:[\\/]|file:\/\/)/;
const MAX_RECORDS = 96;
const MAX_HISTORICAL = 32;
const MAX_REVIEW = 32;
const MAX_GAPS = 64;

const FORBIDDEN_KEYS = new Set([
  'desiredState',
  'currentState',
  'ownerId',
  'nextAction',
  'blocker',
  'proofRequired',
  'reviewAt',
  'sourceDigest',
  'goalGraphRef',
  'goals',
  'missions',
  'tasks',
  'runs',
  'receipts',
  'assignments',
  'loadouts',
  'approvals',
  'tenantActivation',
  'rbac',
  'billing',
  'health',
  'readiness',
]);

export type PortfolioClassification = 'sapling' | 'client-branch' | 'internal-program';
export type PortfolioProgramKind = 'client' | 'company' | 'capability' | 'operations';
export type PortfolioLifecycle = 'proposed' | 'approved' | 'executing' | 'verifying' | 'complete' | 'retired';
export type PortfolioPromotionState = 'proof-only' | 'supervised-branch';
export type PortfolioTenantStatus =
  | 'canonical'
  | 'canonical-parent'
  | 'documented-not-runtime-verified'
  | 'not-applicable'
  | 'unresolved';
export type PortfolioViewerRole = 'founder' | 'operator' | 'viewer';

export interface PortfolioAlias {
  value: string;
  namespace: string;
  tenantAuthority: false;
}

export interface PortfolioTenantIdentity {
  status: PortfolioTenantStatus;
  tenantId: string | null;
}

export interface PortfolioCatalogRecord {
  canonicalId: string;
  workId: string;
  name: string;
  kind: 'sapling' | 'program';
  classification: PortfolioClassification;
  tenantIdentity: PortfolioTenantIdentity;
  parentTenant?: string;
  provenance: readonly string[];
  linkedCanonicalIds: readonly string[];
  aliases: readonly PortfolioAlias[];
  portfolioStatus?: 'active';
  promotionState?: PortfolioPromotionState;
  programKind?: PortfolioProgramKind;
  lifecycle?: PortfolioLifecycle;
  operationalOverlay?: 'paused';
  accountId?: string;
  commercialReuse?: 'white-labelable';
}

export interface PortfolioHistoricalProduct {
  canonicalId: string;
  name: string;
  status: 'archived' | 'completed' | 'paused' | 'white-labelable';
  linkedCanonicalId: string | null;
  provenance: readonly string[];
}

export interface PortfolioClassificationReview {
  canonicalId: string;
  source: string;
  needed: string;
}

export interface PortfolioOperationalGap {
  workId: string;
  gapKind: 'mission-data-needed';
  missingFields: readonly string[];
}

export interface PortfolioCatalogSummary {
  total: 73;
  saplings: 17;
  clientBranches: 41;
  internalPrograms: 15;
  classificationReview: 0;
  historicalProducts: 20;
  operationalGaps: 49;
}

export interface PortfolioCatalogV1 {
  schema: 'cambium.portfolio-catalog.v1';
  version: 1;
  status: 'proposed-read-only';
  readOnly: true;
  sourceSchema: 'thoughtseed.work-object-registry.v1';
  sourceGeneratedAt: '2026-07-29T06:46:00Z';
  classificationDigest: string;
  catalogDigest: string;
  authority: {
    classification: 'vault';
    operational: 'd1-goal-graph';
  };
  summary: PortfolioCatalogSummary;
  records: readonly PortfolioCatalogRecord[];
  historicalProducts: readonly PortfolioHistoricalProduct[];
  classificationReview: readonly PortfolioClassificationReview[];
  operationalGaps: readonly PortfolioOperationalGap[];
}

export interface PortfolioDisplayCatalogSummary {
  total: 77;
  saplings: 18;
  clientBranches: 43;
  internalPrograms: 16;
  classificationReview: 0;
  historicalProducts: 20;
  operationalGaps: 49;
}

/**
 * A presentation-only augmentation of the reviewed catalog. Its action
 * authority points at the immutable 73-record catalog, so this inventory can
 * be rendered without becoming eligible for action, Mission Fabric joins, or
 * approval packets.
 */
export interface PortfolioDisplayCatalogV1 {
  schema: 'cambium.portfolio-display-catalog.v1';
  version: 1;
  status: 'render-and-proposal-only';
  readOnly: true;
  sourceSchema: 'thoughtseed.work-object-registry.v1';
  sourceGeneratedAt: '2026-07-29T06:46:00Z';
  classificationDigest: string;
  catalogDigest: string;
  authority: {
    classification: 'vault';
    operational: 'd1-goal-graph';
  };
  actionAuthority: {
    schema: 'cambium.portfolio-action-authority.v1';
    classificationDigest: string;
    catalogDigest: string;
    admission: 'none';
  };
  proposal: typeof PORTFOLIO_DISPLAY_PROPOSAL;
  summary: PortfolioDisplayCatalogSummary;
  records: readonly PortfolioCatalogRecord[];
  historicalProducts: readonly PortfolioHistoricalProduct[];
  classificationReview: readonly PortfolioClassificationReview[];
  operationalGaps: readonly PortfolioOperationalGap[];
}

export interface PortfolioViewerProjection {
  summary: PortfolioCatalogSummary;
  detail: PortfolioCatalogV1 | null;
}

export interface PortfolioDisplayViewerProjection {
  summary: PortfolioDisplayCatalogSummary;
  detail: PortfolioDisplayCatalogV1 | null;
}

export interface PortfolioJoinMatch {
  canonicalId: string;
  runtimeWorkId: string;
}

export interface PortfolioRuntimeIdentityCollision {
  workId: string;
  occurrences: number;
}

export interface PortfolioJoinReport {
  matchedCount: number;
  catalogOrphanCount: number;
  runtimeOrphanCount: number;
  runtimeIdentityCollisionCount: number;
  matches: readonly PortfolioJoinMatch[];
  catalogOrphans: readonly string[];
  runtimeOrphans: readonly string[];
  runtimeIdentityCollisions: readonly PortfolioRuntimeIdentityCollision[];
}

export class PortfolioCatalogValidationError extends Error {
  constructor(message: string) {
    super(`portfolio catalog validation failed: ${message}`);
    this.name = 'PortfolioCatalogValidationError';
  }
}

const MISSING_MISSION_FIELDS = Object.freeze([
  'desiredState',
  'currentState',
  'ownerId',
  'nextAction',
  'blocker',
  'proofRequired',
  'reviewAt',
  'sourceDigest',
  'goalGraphRef',
] as const);

const SUMMARY: PortfolioCatalogSummary = Object.freeze({
  ...PORTFOLIO_CATALOG_COUNTS,
});

const DISPLAY_SUMMARY: PortfolioDisplayCatalogSummary = Object.freeze({
  ...PORTFOLIO_DISPLAY_CATALOG_COUNTS,
});

function compact<T extends Record<string, unknown>>(value: T): T {
  return Object.fromEntries(Object.entries(value).filter(([, entry]) => entry !== undefined)) as T;
}

function materializeSaplingRows(rows: typeof RAW_SAPLINGS): PortfolioCatalogRecord[] {
  return rows.map((row) => {
    const [workId, name, promotionState, tenantStatus, tenantId, provenance, linkedWorkIds = [], aliases = [], commercialReuse] = row;
    return compact({
      canonicalId: workId,
      workId,
      name,
      kind: 'sapling' as const,
      classification: 'sapling' as const,
      portfolioStatus: 'active' as const,
      promotionState,
      tenantIdentity: { status: tenantStatus, tenantId },
      parentTenant: tenantId ?? undefined,
      provenance: [...provenance],
      linkedCanonicalIds: [...linkedWorkIds],
      aliases: aliases.map(([value, namespace]) => ({ value, namespace, tenantAuthority: false as const })),
      commercialReuse,
    });
  });
}

function materializeRecords(): PortfolioCatalogRecord[] {
  const saplings = materializeSaplingRows(RAW_SAPLINGS);
  const programs = materializeProgramRows(RAW_PROGRAMS);
  return [...saplings, ...programs].sort((a, b) => a.workId.localeCompare(b.workId));
}

function materializeProgramRows(rows: ReadonlyArray<typeof RAW_PROGRAMS[number]>): PortfolioCatalogRecord[] {
  return rows.map((row) => {
    const [workId, name, programKind, lifecycle, tenantStatus, tenantId, provenance, accountId, linkedWorkIds = [], overlay, commercialReuse] = row;
    return compact({
      canonicalId: workId,
      workId,
      name,
      kind: 'program' as const,
      classification: programKind === 'client' ? 'client-branch' as const : 'internal-program' as const,
      programKind,
      lifecycle,
      tenantIdentity: { status: tenantStatus, tenantId },
      parentTenant: tenantId ?? undefined,
      provenance: [...provenance],
      linkedCanonicalIds: [...linkedWorkIds],
      aliases: [],
      accountId,
      operationalOverlay: overlay,
      commercialReuse,
    });
  });
}

function catalogHashPayload(catalog: Omit<PortfolioCatalogV1, 'catalogDigest'> | PortfolioCatalogV1): Record<string, unknown> {
  const { catalogDigest: _catalogDigest, ...payload } = catalog as PortfolioCatalogV1;
  return payload;
}

function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  const record = value as Record<string, unknown>;
  return `{${Object.keys(record).sort().map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`).join(',')}}`;
}

function sha256(value: unknown): string {
  return `sha256:${createHash('sha256').update(canonicalJson(value)).digest('hex')}`;
}

function deepFreeze<T>(value: T): T {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
  for (const child of Object.values(value as Record<string, unknown>)) deepFreeze(child);
  return Object.freeze(value);
}

function buildCatalog(): PortfolioCatalogV1 {
  const withoutDigest: Omit<PortfolioCatalogV1, 'catalogDigest'> = {
    schema: 'cambium.portfolio-catalog.v1',
    version: 1,
    status: 'proposed-read-only',
    readOnly: true,
    sourceSchema: 'thoughtseed.work-object-registry.v1',
    sourceGeneratedAt: '2026-07-29T06:46:00Z',
    classificationDigest: PORTFOLIO_CLASSIFICATION_DIGEST,
    authority: {
      classification: 'vault',
      operational: 'd1-goal-graph',
    },
    summary: SUMMARY,
    records: materializeRecords(),
    historicalProducts: RAW_HISTORICAL_PRODUCTS.map(([canonicalId, name, status, linkedCanonicalId, source]) => ({
      canonicalId,
      name,
      status,
      linkedCanonicalId,
      provenance: [source],
    })),
    classificationReview: RAW_CLASSIFICATION_REVIEW.map(([canonicalId, source, needed]) => ({
      canonicalId,
      source,
      needed,
    })),
    operationalGaps: RAW_OPERATIONAL_GAP_WORK_IDS.map((workId) => ({
      workId,
      gapKind: 'mission-data-needed',
      missingFields: MISSING_MISSION_FIELDS,
    })),
  };
  return {
    ...withoutDigest,
    catalogDigest: sha256(withoutDigest),
  };
}

function fail(message: string): never {
  throw new PortfolioCatalogValidationError(message);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function rejectForbiddenMaterial(value: unknown, path = 'catalog'): void {
  if (typeof value === 'string' && ABSOLUTE_PATH.test(value)) fail(`${path} contains an absolute path`);
  if (Array.isArray(value)) {
    value.forEach((entry, index) => rejectForbiddenMaterial(entry, `${path}[${index}]`));
    return;
  }
  if (!isRecord(value)) return;
  for (const [key, entry] of Object.entries(value)) {
    if (FORBIDDEN_KEYS.has(key)) fail(`${path}.${key} is a live operational field`);
    rejectForbiddenMaterial(entry, `${path}.${key}`);
  }
}

function expectEnum(value: unknown, allowed: readonly string[], field: string): void {
  if (typeof value !== 'string' || !allowed.includes(value)) fail(`${field} has an invalid enum value`);
}

function validateRecord(record: PortfolioCatalogRecord, index: number): void {
  const field = `records[${index}]`;
  if (!isRecord(record)) fail(`${field} is not an object`);
  if (record.canonicalId !== record.workId || !WORK_ID.test(record.workId)) fail(`${field}.workId is not canonical`);
  if (typeof record.name !== 'string' || !record.name || record.name.length > 160) fail(`${field}.name is invalid`);
  expectEnum(record.kind, ['sapling', 'program'], `${field}.kind`);
  expectEnum(record.classification, ['sapling', 'client-branch', 'internal-program'], `${field}.classification`);
  expectEnum(record.tenantIdentity?.status, ['canonical', 'canonical-parent', 'documented-not-runtime-verified', 'not-applicable', 'unresolved'], `${field}.tenantIdentity.status`);
  const tenantId = record.tenantIdentity?.tenantId;
  if (record.tenantIdentity.status === 'canonical' || record.tenantIdentity.status === 'canonical-parent') {
    if (typeof tenantId !== 'string' || !tenantId) fail(`${field}.tenantIdentity.tenantId is required`);
  } else if (tenantId !== null) {
    fail(`${field}.tenantIdentity.tenantId must be null`);
  }
  if (record.parentTenant !== undefined && record.parentTenant !== tenantId) fail(`${field}.parentTenant drifted`);
  if (record.operationalOverlay !== undefined) expectEnum(record.operationalOverlay, ['paused'], `${field}.operationalOverlay`);
  if (record.commercialReuse !== undefined) expectEnum(record.commercialReuse, ['white-labelable'], `${field}.commercialReuse`);
  if (record.kind === 'sapling') {
    if (record.classification !== 'sapling' || !record.workId.startsWith('sapling:')) fail(`${field} has mismatched Sapling identity`);
    if (record.portfolioStatus !== 'active') fail(`${field}.portfolioStatus has an invalid enum value`);
    expectEnum(record.promotionState, ['proof-only', 'supervised-branch'], `${field}.promotionState`);
    if (record.programKind !== undefined || record.lifecycle !== undefined) fail(`${field} mixes Sapling and Program fields`);
  } else {
    expectEnum(record.programKind, ['client', 'company', 'capability', 'operations'], `${field}.programKind`);
    expectEnum(record.lifecycle, ['proposed', 'approved', 'executing', 'verifying', 'complete', 'retired'], `${field}.lifecycle`);
    const expectedClassification = record.programKind === 'client' ? 'client-branch' : 'internal-program';
    const expectedPrefix = record.programKind === 'client' ? 'branch:' : 'program:';
    if (record.classification !== expectedClassification || !record.workId.startsWith(expectedPrefix)) fail(`${field} has mismatched Program identity`);
    if (record.promotionState !== undefined) fail(`${field} mixes Program and Sapling fields`);
  }
  if (!Array.isArray(record.provenance)
    || record.provenance.length < 1
    || record.provenance.length > 8
    || record.provenance.some((source) => typeof source !== 'string' || !source || source.length > 240)) fail(`${field}.provenance is invalid`);
  if (!Array.isArray(record.linkedCanonicalIds) || record.linkedCanonicalIds.some((id) => typeof id !== 'string' || !CANONICAL_ID.test(id))) fail(`${field}.linkedCanonicalIds is invalid`);
  if (!Array.isArray(record.aliases) || record.aliases.some((alias) => (
    !isRecord(alias)
    || typeof alias.value !== 'string'
    || !alias.value
    || typeof alias.namespace !== 'string'
    || !alias.namespace
    || alias.tenantAuthority !== false
  ))) fail(`${field}.aliases is invalid`);
  if (record.workId === 'sapling:fitcheck') {
    if (record.parentTenant !== 'cambium' || record.tenantIdentity.tenantId !== 'cambium') fail('Fitcheck parent tenant drifted');
    const aliasValues = record.aliases.map((alias) => alias.value).sort();
    if (canonicalJson(aliasValues) !== canonicalJson(['FitCheck', 'getfitcheck'])) fail('Fitcheck aliases drifted');
  }
}

export function validatePortfolioCatalog(catalog: unknown): asserts catalog is PortfolioCatalogV1 {
  if (!isRecord(catalog)) fail('catalog is not an object');
  if (catalog.schema !== 'cambium.portfolio-catalog.v1' || catalog.version !== 1) fail('schema or version drifted');
  if (catalog.status !== 'proposed-read-only' || catalog.readOnly !== true) fail('catalog is not proposed read-only');
  if (catalog.sourceSchema !== 'thoughtseed.work-object-registry.v1') fail('source schema drifted');
  if (catalog.sourceGeneratedAt !== '2026-07-29T06:46:00Z') fail('source generation time drifted');
  if (catalog.classificationDigest !== PORTFOLIO_CLASSIFICATION_DIGEST) fail('classification digest drifted');
  if (!isRecord(catalog.authority)
    || catalog.authority.classification !== 'vault'
    || catalog.authority.operational !== 'd1-goal-graph') fail('authority drifted');
  if (!SHA256.test(String(catalog.catalogDigest ?? ''))) fail('catalog digest is malformed');
  rejectForbiddenMaterial(catalog);

  const records = catalog.records;
  const historicalProducts = catalog.historicalProducts;
  const classificationReview = catalog.classificationReview;
  const operationalGaps = catalog.operationalGaps;
  if (!Array.isArray(records) || records.length !== 73 || records.length > MAX_RECORDS) fail('record count drifted');
  if (!Array.isArray(historicalProducts) || historicalProducts.length !== 20 || historicalProducts.length > MAX_HISTORICAL) fail('historical count drifted');
  if (!Array.isArray(classificationReview) || classificationReview.length !== 0 || classificationReview.length > MAX_REVIEW) fail('classification review count drifted');
  if (!Array.isArray(operationalGaps) || operationalGaps.length !== 49 || operationalGaps.length > MAX_GAPS) fail('operational gap count drifted');

  records.forEach((record, index) => validateRecord(record as PortfolioCatalogRecord, index));
  const ids = records.map((record) => (record as PortfolioCatalogRecord).workId);
  if (new Set(ids).size !== ids.length) fail('duplicate WorkObject identity');
  const saplings = records.filter((record) => (record as PortfolioCatalogRecord).classification === 'sapling').length;
  const clients = records.filter((record) => (record as PortfolioCatalogRecord).classification === 'client-branch').length;
  const programs = records.filter((record) => (record as PortfolioCatalogRecord).classification === 'internal-program').length;
  if (saplings !== 17 || clients !== 41 || programs !== 15) fail('classification counts drifted');

  const historicalIds = new Set<string>();
  for (const [index, value] of historicalProducts.entries()) {
    if (!isRecord(value)
      || typeof value.canonicalId !== 'string'
      || !/^historical-product:[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value.canonicalId)
      || historicalIds.has(value.canonicalId)
      || typeof value.name !== 'string'
      || !value.name
      || !['archived', 'completed', 'paused', 'white-labelable'].includes(String(value.status))
      || (value.linkedCanonicalId !== null && (typeof value.linkedCanonicalId !== 'string' || !WORK_ID.test(value.linkedCanonicalId)))
      || !Array.isArray(value.provenance)
      || value.provenance.length !== 1) fail(`historicalProducts[${index}] is invalid`);
    historicalIds.add(value.canonicalId);
  }
  const reviewIds = new Set<string>();
  for (const [index, value] of classificationReview.entries()) {
    if (!isRecord(value)
      || typeof value.canonicalId !== 'string'
      || !/^review:[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value.canonicalId)
      || reviewIds.has(value.canonicalId)
      || typeof value.source !== 'string'
      || !value.source
      || typeof value.needed !== 'string'
      || !value.needed) fail(`classificationReview[${index}] is invalid`);
    reviewIds.add(value.canonicalId);
  }
  const gapIds = new Set<string>();
  for (const [index, value] of operationalGaps.entries()) {
    if (!isRecord(value)
      || typeof value.workId !== 'string'
      || !WORK_ID.test(value.workId)
      || !ids.includes(value.workId)
      || gapIds.has(value.workId)
      || value.gapKind !== 'mission-data-needed'
      || !Array.isArray(value.missingFields)
      || canonicalJson(value.missingFields) !== canonicalJson(MISSING_MISSION_FIELDS)) fail(`operationalGaps[${index}] is invalid`);
    gapIds.add(value.workId);
  }

  const summary = catalog.summary;
  if (!isRecord(summary)
    || summary.total !== 73
    || summary.saplings !== 17
    || summary.clientBranches !== 41
    || summary.internalPrograms !== 15
    || summary.classificationReview !== 0
    || summary.historicalProducts !== 20
    || summary.operationalGaps !== 49) fail('summary drifted');

  const actualDigest = sha256(catalogHashPayload(catalog as unknown as PortfolioCatalogV1));
  if (actualDigest !== catalog.catalogDigest) fail('catalog digest does not match canonical content');
  if (actualDigest !== PORTFOLIO_CATALOG_DIGEST) {
    fail(`checked-in catalog digest drifted: expected ${PORTFOLIO_CATALOG_DIGEST}, received ${actualDigest}`);
  }
}

const BUILT_CATALOG = buildCatalog();
validatePortfolioCatalog(BUILT_CATALOG);
export const PORTFOLIO_CATALOG: PortfolioCatalogV1 = deepFreeze(BUILT_CATALOG);

export interface PortfolioReviewedCatalogVersion {
  version: number;
  catalogDigest: string;
  workIds: readonly string[];
}

// Rebuilds every historical reviewed version by removing the admissions made
// after it, and fails the module closed unless each rebuilt digest equals its
// reviewed pin. Only these verified versions can bind a receipt.
export function verifyReviewedCatalogVersions(
  current: PortfolioCatalogV1,
  versions: readonly { version: number; catalogDigest: string; admittedWorkIds: readonly string[] }[],
): readonly PortfolioReviewedCatalogVersion[] {
  const currentIds = new Set(current.records.map((record) => record.workId));
  const latest = versions.at(-1);
  if (!latest || latest.catalogDigest !== current.catalogDigest) fail('current reviewed catalog version drifted');
  const digests = new Set<string>();
  const admitted = new Set<string>();
  versions.forEach((entry, index) => {
    if (entry.version !== index + 1 || !SHA256.test(entry.catalogDigest) || digests.has(entry.catalogDigest)) {
      fail(`reviewed catalog version ${index + 1} is invalid`);
    }
    digests.add(entry.catalogDigest);
    if (index === 0 && entry.admittedWorkIds.length !== 0) fail('baseline reviewed catalog version cannot admit');
    if (index > 0 && entry.admittedWorkIds.length === 0) fail(`reviewed catalog version ${entry.version} admits nothing`);
    for (const workId of entry.admittedWorkIds) {
      if (!currentIds.has(workId) || admitted.has(workId)) fail(`reviewed catalog version ${entry.version} admission is invalid`);
      admitted.add(workId);
    }
  });

  const { catalogDigest: _catalogDigest, ...payload } = current;
  const removed = new Set<string>();
  const result: PortfolioReviewedCatalogVersion[] = [];
  for (let index = versions.length - 1; index >= 0; index -= 1) {
    const entry = versions[index];
    const records = payload.records.filter((record) => !removed.has(record.workId));
    const historical = {
      ...payload,
      summary: {
        ...payload.summary,
        total: records.length,
        saplings: records.filter((record) => record.classification === 'sapling').length,
        clientBranches: records.filter((record) => record.classification === 'client-branch').length,
        internalPrograms: records.filter((record) => record.classification === 'internal-program').length,
        operationalGaps: payload.operationalGaps.filter((gap) => !removed.has(gap.workId)).length,
      },
      records,
      operationalGaps: payload.operationalGaps.filter((gap) => !removed.has(gap.workId)),
    };
    if (sha256(historical) !== entry.catalogDigest) {
      fail(`reviewed catalog version ${entry.version} is not reproducible from the current catalog`);
    }
    result.unshift(deepFreeze({
      version: entry.version,
      catalogDigest: entry.catalogDigest,
      workIds: records.map((record) => record.workId).sort(),
    }));
    for (const workId of entry.admittedWorkIds) removed.add(workId);
  }
  return Object.freeze(result);
}

export const PORTFOLIO_REVIEWED_CATALOGS = verifyReviewedCatalogVersions(PORTFOLIO_CATALOG, PORTFOLIO_REVIEWED_CATALOG_VERSIONS);

export function reviewedPortfolioCatalogVersion(catalogDigest: unknown): PortfolioReviewedCatalogVersion | null {
  return PORTFOLIO_REVIEWED_CATALOGS.find((entry) => entry.catalogDigest === catalogDigest) ?? null;
}

function buildDisplayCatalog(): PortfolioDisplayCatalogV1 {
  const actionAuthority = {
    schema: 'cambium.portfolio-action-authority.v1' as const,
    classificationDigest: PORTFOLIO_CLASSIFICATION_DIGEST,
    catalogDigest: PORTFOLIO_CATALOG_DIGEST,
    admission: 'none' as const,
  };
  const withoutDigest: Omit<PortfolioDisplayCatalogV1, 'catalogDigest'> = {
    schema: 'cambium.portfolio-display-catalog.v1',
    version: 1,
    status: 'render-and-proposal-only',
    readOnly: true,
    sourceSchema: 'thoughtseed.work-object-registry.v1',
    sourceGeneratedAt: '2026-07-29T06:46:00Z',
    // The unchanged 73-record classification source remains the base of this
    // mixed inventory. The newer canonical source is named only inside the
    // finite proposal, so it cannot be mistaken for action authority.
    classificationDigest: PORTFOLIO_CLASSIFICATION_DIGEST,
    authority: {
      classification: 'vault',
      operational: 'd1-goal-graph',
    },
    actionAuthority,
    proposal: PORTFOLIO_DISPLAY_PROPOSAL,
    summary: DISPLAY_SUMMARY,
    records: [
      ...PORTFOLIO_CATALOG.records,
      ...materializeSaplingRows(PORTFOLIO_DISPLAY_PROPOSAL_SAPLINGS),
      ...materializeProgramRows(PORTFOLIO_DISPLAY_PROPOSAL_PROGRAMS),
    ].sort((a, b) => a.workId.localeCompare(b.workId)),
    historicalProducts: PORTFOLIO_CATALOG.historicalProducts,
    classificationReview: PORTFOLIO_CATALOG.classificationReview,
    operationalGaps: PORTFOLIO_CATALOG.operationalGaps,
  };
  return {
    ...withoutDigest,
    catalogDigest: sha256(withoutDigest),
  };
}

export function validatePortfolioDisplayCatalog(catalog: unknown): asserts catalog is PortfolioDisplayCatalogV1 {
  if (!isRecord(catalog)) fail('display catalog is not an object');
  if (catalog.schema !== 'cambium.portfolio-display-catalog.v1' || catalog.version !== 1) {
    fail('display catalog schema or version drifted');
  }
  if (catalog.status !== 'render-and-proposal-only' || catalog.readOnly !== true) {
    fail('display catalog is not render-and-proposal-only');
  }
  if (catalog.sourceSchema !== 'thoughtseed.work-object-registry.v1'
    || catalog.sourceGeneratedAt !== '2026-07-29T06:46:00Z'
    || catalog.classificationDigest !== PORTFOLIO_CLASSIFICATION_DIGEST) {
    fail('display catalog base source drifted');
  }
  if (!isRecord(catalog.authority)
    || catalog.authority.classification !== 'vault'
    || catalog.authority.operational !== 'd1-goal-graph') {
    fail('display catalog authority drifted');
  }
  if (!isRecord(catalog.actionAuthority)
    || catalog.actionAuthority.schema !== 'cambium.portfolio-action-authority.v1'
    || catalog.actionAuthority.classificationDigest !== PORTFOLIO_CLASSIFICATION_DIGEST
    || catalog.actionAuthority.catalogDigest !== PORTFOLIO_CATALOG_DIGEST
    || catalog.actionAuthority.admission !== 'none') {
    fail('display catalog action authority drifted');
  }
  if (canonicalJson(catalog.proposal) !== canonicalJson(PORTFOLIO_DISPLAY_PROPOSAL)) {
    fail('display catalog proposal drifted');
  }
  if (!SHA256.test(String(catalog.catalogDigest ?? ''))) fail('display catalog digest is malformed');
  rejectForbiddenMaterial(catalog, 'displayCatalog');

  const records = catalog.records;
  if (!Array.isArray(records) || records.length !== 77 || records.length > MAX_RECORDS) {
    fail('display catalog record count drifted');
  }
  records.forEach((record, index) => validateRecord(record as PortfolioCatalogRecord, index));
  const ids = records.map((record) => (record as PortfolioCatalogRecord).workId);
  if (new Set(ids).size !== ids.length) fail('display catalog has duplicate WorkObject identity');
  const saplings = records.filter((record) => (record as PortfolioCatalogRecord).classification === 'sapling').length;
  const clients = records.filter((record) => (record as PortfolioCatalogRecord).classification === 'client-branch').length;
  const programs = records.filter((record) => (record as PortfolioCatalogRecord).classification === 'internal-program').length;
  if (saplings !== 18 || clients !== 43 || programs !== 16) fail('display catalog classification counts drifted');
  if (canonicalJson(catalog.summary) !== canonicalJson(DISPLAY_SUMMARY)) fail('display catalog summary drifted');

  const actionRecords = new Map(PORTFOLIO_CATALOG.records.map((record) => [record.workId, record]));
  for (const [workId, actionRecord] of actionRecords) {
    const displayRecord = records.find((record) => (record as PortfolioCatalogRecord).workId === workId);
    if (displayRecord === undefined || canonicalJson(displayRecord) !== canonicalJson(actionRecord)) {
      fail(`display catalog changed approved action record ${workId}`);
    }
  }
  const expectedProposals = [
    ...materializeSaplingRows(PORTFOLIO_DISPLAY_PROPOSAL_SAPLINGS),
    ...materializeProgramRows(PORTFOLIO_DISPLAY_PROPOSAL_PROGRAMS),
  ];
  const expectedProposalIds = new Set(expectedProposals.map((record) => record.workId));
  for (const expected of expectedProposals) {
    const displayRecord = records.find((record) => (record as PortfolioCatalogRecord).workId === expected.workId);
    if (displayRecord === undefined || canonicalJson(displayRecord) !== canonicalJson(expected)) {
      fail(`display catalog proposal record drifted: ${expected.workId}`);
    }
  }
  if (ids.some((workId) => !actionRecords.has(workId) && !expectedProposalIds.has(workId))) {
    fail('display catalog contains an unselected proposal identity');
  }
  if (canonicalJson(catalog.historicalProducts) !== canonicalJson(PORTFOLIO_CATALOG.historicalProducts)
    || canonicalJson(catalog.classificationReview) !== canonicalJson(PORTFOLIO_CATALOG.classificationReview)
    || canonicalJson(catalog.operationalGaps) !== canonicalJson(PORTFOLIO_CATALOG.operationalGaps)) {
    fail('display catalog changed action catalog supplementary projections');
  }
  const actualDigest = sha256(catalogHashPayload(catalog as unknown as PortfolioCatalogV1));
  if (actualDigest !== catalog.catalogDigest) fail('display catalog digest does not match canonical content');
  if (actualDigest !== EXPECTED_PORTFOLIO_DISPLAY_CATALOG_DIGEST) {
    fail(`display catalog digest drifted: expected ${EXPECTED_PORTFOLIO_DISPLAY_CATALOG_DIGEST}, received ${actualDigest}`);
  }
}

const BUILT_DISPLAY_CATALOG = buildDisplayCatalog();
validatePortfolioDisplayCatalog(BUILT_DISPLAY_CATALOG);
export const PORTFOLIO_DISPLAY_CATALOG: PortfolioDisplayCatalogV1 = deepFreeze(BUILT_DISPLAY_CATALOG);
export const PORTFOLIO_DISPLAY_CATALOG_DIGEST = PORTFOLIO_DISPLAY_CATALOG.catalogDigest;

export function portfolioCatalogForViewer(
  catalog: PortfolioCatalogV1,
  role: PortfolioViewerRole | string,
): PortfolioViewerProjection {
  validatePortfolioCatalog(catalog);
  return {
    summary: catalog.summary,
    detail: role === 'founder' ? catalog : null,
  };
}

export function portfolioDisplayCatalogForViewer(
  catalog: PortfolioDisplayCatalogV1,
  role: PortfolioViewerRole | string,
): PortfolioDisplayViewerProjection {
  validatePortfolioDisplayCatalog(catalog);
  return {
    summary: catalog.summary,
    detail: role === 'founder' ? catalog : null,
  };
}

function runtimeWorkIdFrom(value: unknown): string | null {
  if (!isRecord(value)) return null;
  const candidate = value.kind === 'work' && isRecord(value.value) ? value.value : value;
  if (!isRecord(candidate) || typeof candidate.workId !== 'string') return null;
  const workId = candidate.workId.trim();
  return /^[A-Za-z0-9_.:-]{1,160}$/.test(workId) ? workId : null;
}

function canonicalRuntimeIdentity(value: unknown): { canonicalId: string; runtimeWorkId: string } | null {
  if (!isRecord(value)) return null;
  const candidate = value.kind === 'work' && isRecord(value.value) ? value.value : value;
  if (!isRecord(candidate)) return null;
  const runtimeWorkId = runtimeWorkIdFrom(value);
  if (runtimeWorkId === null) return null;
  const slug = '[a-z0-9]+(?:-[a-z0-9]+)*';
  if (candidate.kind === 'sapling') {
    if (new RegExp(`^sapling:${slug}$`).test(runtimeWorkId)) return { canonicalId: runtimeWorkId, runtimeWorkId };
    return null;
  }
  if (candidate.kind !== 'program') return null;
  const prefix = candidate.programKind === 'client' ? 'branch' : (
    candidate.programKind === 'company' || candidate.programKind === 'capability' || candidate.programKind === 'operations'
      ? 'program'
      : null
  );
  if (!prefix) return null;
  if (new RegExp(`^${prefix}:${slug}$`).test(runtimeWorkId)) return { canonicalId: runtimeWorkId, runtimeWorkId };
  return null;
}

export function buildPortfolioJoinReport(
  catalog: PortfolioCatalogV1,
  runtimeWorkNodes: readonly unknown[],
  tenantId = 'cambium',
): PortfolioJoinReport {
  validatePortfolioCatalog(catalog);
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(tenantId)) throw new TypeError('tenantId must be a canonical tenant slug');
  const catalogIds = new Set(catalog.records.map((record) => record.workId));
  const joinEligibleIds = new Set(
    catalog.records
      .filter((record) => (
        record.tenantIdentity.status === 'not-applicable'
        || (
          (record.tenantIdentity.status === 'canonical' || record.tenantIdentity.status === 'canonical-parent')
          && record.tenantIdentity.tenantId === tenantId
        )
      ))
      .map((record) => record.workId),
  );
  const runtimeIdentities = new Map<string, { runtimeWorkId: string; occurrences: number }>();
  const rejectedRuntimeIds = new Set<string>();
  for (const node of Array.isArray(runtimeWorkNodes) ? runtimeWorkNodes : []) {
    const identity = canonicalRuntimeIdentity(node);
    if (!identity) {
      const rejected = runtimeWorkIdFrom(node);
      if (rejected !== null) rejectedRuntimeIds.add(rejected);
      continue;
    }
    const existing = runtimeIdentities.get(identity.canonicalId);
    runtimeIdentities.set(identity.canonicalId, {
      runtimeWorkId: identity.runtimeWorkId,
      occurrences: (existing?.occurrences ?? 0) + 1,
    });
  }
  const runtimeIdentityCollisions = [...runtimeIdentities.entries()]
    .filter(([, identity]) => identity.occurrences > 1)
    .map(([workId, identity]) => ({ workId, occurrences: identity.occurrences }))
    .sort((a, b) => a.workId.localeCompare(b.workId));
  const collisionIds = new Set(runtimeIdentityCollisions.map((collision) => collision.workId));
  const matches = [...runtimeIdentities.entries()]
    .filter(([canonicalId]) => joinEligibleIds.has(canonicalId) && !collisionIds.has(canonicalId))
    .map(([canonicalId, identity]) => ({ canonicalId, runtimeWorkId: identity.runtimeWorkId }))
    .sort((a, b) => a.canonicalId.localeCompare(b.canonicalId));
  const matchedIds = new Set(matches.map((match) => match.canonicalId));
  const catalogOrphans = [...catalogIds].filter((id) => !matchedIds.has(id)).sort();
  const runtimeOrphans = [...new Set([
    ...rejectedRuntimeIds,
    ...[...runtimeIdentities.keys()].filter((id) => !joinEligibleIds.has(id) || collisionIds.has(id)),
  ])].sort();
  return deepFreeze({
    matchedCount: matches.length,
    catalogOrphanCount: catalogOrphans.length,
    runtimeOrphanCount: runtimeOrphans.length,
    runtimeIdentityCollisionCount: runtimeIdentityCollisions.length,
    matches,
    catalogOrphans,
    runtimeOrphans,
    runtimeIdentityCollisions,
  });
}

export function portfolioPairDigest(graphDigest: string, catalogDigest: string): string {
  if (typeof graphDigest !== 'string' || !SHA256.test(graphDigest)) throw new TypeError('graphDigest must be sha256:<hex>');
  if (typeof catalogDigest !== 'string' || !SHA256.test(catalogDigest)) throw new TypeError('catalogDigest must be sha256:<hex>');
  return sha256({ graphDigest, catalogDigest });
}
