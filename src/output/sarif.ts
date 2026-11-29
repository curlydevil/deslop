// SARIF 2.1.0, for CI and static analysis aggregators (GitHub Code
// Scanning, SonarQube, reviewdog, ...).

import { type Diagnostic, type Lint, LINTS, type Location } from '../lints/diagnostic.js';
import { HOMEPAGE, TOOL, VERSION } from '../tool.js';
import { type Json, stringify } from './json.js';

export const SCHEMA = 'https://json.schemastore.org/sarif-2.1.0.json';
export const SARIF_VERSION = '2.1.0';

/** The name of the fingerprint each result carries: its key, stable across runs. */
export const FINGERPRINT = `${TOOL}/v1`;

const DESCRIPTIONS: Record<Lint, string> = {
  'module-cycle': 'Modules depend on each other in a cycle',
  tangle: 'Items depend on each other in a cycle across modules or beyond what fits in mind',
  'field-leak': 'A field is manipulated outside its owning type',
  'shallow-module': 'A module exposes too much of its interface relative to what it hides',
  'wide-directory': 'A directory holds too many files and subdirectories',
  'long-file': 'A source file exceeds the maximum line count',
};

export function renderSarif(diagnostics: readonly Diagnostic[]): string {
  const driver: { [key: string]: Json } = {
    name: TOOL,
    version: VERSION,
    rules: LINTS.map((lint) => ({
      id: lint,
      shortDescription: { text: DESCRIPTIONS[lint] },
      defaultConfiguration: { level: 'error' },
    })),
  };
  if (HOMEPAGE !== undefined) driver['informationUri'] = HOMEPAGE;
  return stringify({
    $schema: SCHEMA,
    version: SARIF_VERSION,
    runs: [{ tool: { driver }, results: diagnostics.map(result) }],
  });
}

function result(diagnostic: Diagnostic): Json {
  const out: { [key: string]: Json } = {
    ruleId: diagnostic.lint,
    ruleIndex: LINTS.indexOf(diagnostic.lint),
    level: 'error',
    message: { text: [diagnostic.message, ...diagnostic.notes].join('\n') },
    partialFingerprints: { [FINGERPRINT]: diagnostic.key },
  };
  if (diagnostic.location !== undefined) out['locations'] = [location(diagnostic.location)];
  const picture = diagnostic.picture;
  if (picture.kind === 'Circle' && picture.steps.length > 0) {
    out['relatedLocations'] = picture.steps.map((step, index) => ({
      ...location(step.site),
      id: index + 1,
      message: { text: `\`${step.member}\`: ${step.uses}` },
    }));
  }
  return out;
}

function location(at: Location): { [key: string]: Json } {
  return {
    physicalLocation: {
      artifactLocation: { uri: artifactUri(at.file) },
      region: { startLine: Math.max(at.line, 1), startColumn: 1 },
    },
  };
}

const UNRESERVED = /^[A-Za-z0-9\-._~]$/;

/** A relative URI: each byte past the unreserved ones percent-encoded, `\` written as `/`. */
export function artifactUri(file: string): string {
  let uri = '';
  for (const byte of new TextEncoder().encode(file)) {
    const char = String.fromCharCode(byte);
    if (char === '/' || char === '\\') uri += '/';
    else if (byte < 0x80 && UNRESERVED.test(char)) uri += char;
    else uri += `%${byte.toString(16).toUpperCase().padStart(2, '0')}`;
  }
  return uri;
}
