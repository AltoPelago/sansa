#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveAddress } from '../src/index.js';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const ctsRoot = process.env.AEONITE_CTS_ROOT
  ? resolve(process.env.AEONITE_CTS_ROOT)
  : resolve(root, '..', '..', 'aeonite-org', 'aeonite-cts', 'cts');
const nodeModelSnapshot = 'sansa-node-model-revision-cts-v1-snapshot-0.2';
let manifestFile = 'sansa-resolve-cts.v1.json';
if (process.argv.includes('--child-identity')) manifestFile = 'sansa-child-identity-resolve-cts.v1.next.json';
if (process.argv.includes('--node-model')) manifestFile = 'sansa-node-model-revision-cts.v1.snapshot-0.2.json';
const manifestPath = readArg('--cts') ?? resolve(ctsRoot, 'sansa', 'v1', manifestFile);

const manifest = readJson(manifestPath);
if (process.argv.includes('--node-model')
  && (manifest.meta?.snapshot_id !== nodeModelSnapshot
    || manifest.meta.status !== 'experimental'
    || manifest.meta.expected_test_count !== 5)) {
  throw new Error(`Expected the five-case frozen Resolve snapshot ${nodeModelSnapshot}`);
}
let pass = 0;
let fail = 0;

console.log('Running SANSA resolve CTS against @altopelago/sansa');

for (const suiteRef of manifest.suites ?? []) {
  const suitePath = resolve(dirname(manifestPath), suiteRef.file);
  const suite = readJson(suitePath);
  const namespaces = buildNamespaces(suite.fixtures?.namespaces ?? []);
  console.log(`\n--- Suite: ${suite.title} ---`);

  const excluded = new Set(suiteRef.exclude_tests ?? []);
  for (const test of (suite.tests ?? []).filter(test => !excluded.has(test.id))) {
    const failures = runTest(test, namespaces);
    if (failures.length > 0) {
      fail += 1;
      console.log(`FAIL ${test.id}`);
      for (const failure of failures) console.log(`   - ${failure}`);
    } else {
      pass += 1;
      console.log(`PASS ${test.id}`);
    }
  }
}

console.log(`\nSummary: pass=${pass} fail=${fail}`);
const expectedCount = manifest.meta?.expected_test_count;
if (expectedCount !== undefined && pass + fail !== expectedCount) {
  throw new Error(`Expected ${expectedCount} Resolve cases, ran ${pass + fail}`);
}
process.exit(fail > 0 ? 1 : 0);

function runTest(test, namespaces) {
  const failures = [];
  const expected = test.expected ?? {};
  const source = String(test.input?.source ?? '');
  const fixture = namespaces.get(test.input?.namespace);

  if (!fixture) {
    failures.push(`unknown namespace fixture: ${test.input?.namespace ?? null}`);
    return failures;
  }

  const options = {};
  if (typeof test.input?.contextualRoot === 'string') {
    const contextualRoot = fixture.byAddress.get(test.input.contextualRoot);
    if (!contextualRoot) {
      failures.push(`unknown contextualRoot binding: ${test.input.contextualRoot}`);
      return failures;
    }
    options.contextualRoot = contextualRoot;
  }
  if (test.input?.parentTraversal === 'forbid') {
    options.parentTraversal = 'forbid';
  }
  if (test.input?.failOnParentFromEffectiveRoot === true) {
    options.failOnParentFromEffectiveRoot = true;
  }
  if (Number.isSafeInteger(test.input?.maxBindings)) {
    options.maxBindings = test.input.maxBindings;
  }

  if (Object.hasOwn(test.input ?? {}, 'maxIdentityInspections')) options.maxIdentityInspections = test.input.maxIdentityInspections;
  fixture.resetIdentityCalls();
  const result = resolveAddress(source, fixture.namespace, options);
  if (Number.isSafeInteger(expected.identityCalls) && fixture.identityCalls() !== expected.identityCalls) {
    failures.push(`identityCalls mismatch: expected ${expected.identityCalls}, got ${fixture.identityCalls()}`);
  }

  if (result.ok !== Boolean(expected.ok)) {
    failures.push(`ok mismatch: expected ${Boolean(expected.ok)}, got ${result.ok}`);
  }

  if (!result.ok) {
    const expectedCode = expected.error;
    if (typeof expectedCode === 'string') {
      const actualCode = result.errors?.[0]?.code ?? null;
      if (actualCode !== expectedCode) {
        failures.push(`error mismatch: expected ${expectedCode}, got ${actualCode}`);
      }
    }
    if (Number.isInteger(expected.selectorIndex)) {
      const actualSelectorIndex = result.errors?.[0]?.selectorIndex;
      if (actualSelectorIndex !== expected.selectorIndex) {
        failures.push(`selectorIndex mismatch: expected ${expected.selectorIndex}, got ${actualSelectorIndex ?? null}`);
      }
    }
    if (typeof expected.identity === 'string' && result.errors?.[0]?.identity !== expected.identity) {
      failures.push(`identity mismatch: expected ${expected.identity}, got ${result.errors?.[0]?.identity ?? null}`);
    }
    if (Number.isSafeInteger(expected.limit) && result.errors?.[0]?.limit !== expected.limit) {
      failures.push(`limit mismatch: expected ${expected.limit}, got ${result.errors?.[0]?.limit ?? null}`);
    }
    if (Number.isSafeInteger(expected.observed) && result.errors?.[0]?.observed !== expected.observed) {
      failures.push(`observed mismatch: expected ${expected.observed}, got ${result.errors?.[0]?.observed ?? null}`);
    }
    return failures;
  }

  if (Array.isArray(expected.addresses)) {
    compareArray(expected.addresses, result.bindings.map((binding) => binding.address), 'addresses', failures);
  }

  return failures;
}

function buildNamespaces(entries) {
  const output = new Map();
  for (const entry of entries) {
    const byAddress = new Map();
    const parents = new Map();
    indexBindingTree(entry.root, byAddress, parents);
    let identityCalls = 0;
    output.set(entry.id, {
      byAddress,
      identityCalls: () => identityCalls,
      resetIdentityCalls: () => { identityCalls = 0; },
      namespace: {
        root: entry.root,
        ...(entry.supportsIdentity === true
          ? { identity: (binding) => { identityCalls += 1; return binding.identity; } }
          : {}),
        children: (binding) => binding.children ?? [],
        attributeSpace: (binding) => binding.attributeSpace,
        ...(entry.supportsParentTraversal === true
          ? { parent: (binding) => parents.get(binding) }
          : {}),
        ...(entry.supportsLocalSpaces === true
          ? { localSpace: (binding, name) => binding.localSpaces?.[name] }
          : {}),
      },
    });
  }
  return output;
}

function indexBindingTree(binding, output, parents, parent = null) {
  output.set(binding.address, binding);
  parents.set(binding, parent);
  for (const child of binding.children ?? []) indexBindingTree(child, output, parents, binding);
  if (binding.attributeSpace) indexBindingTree(binding.attributeSpace, output, parents, binding);
  for (const localSpace of Object.values(binding.localSpaces ?? {})) indexBindingTree(localSpace, output, parents, binding);
}

function compareArray(expected, actual, label, failures) {
  if (expected.length !== actual.length) {
    failures.push(`${label} length mismatch: expected ${expected.length}, got ${actual.length}`);
    return;
  }
  for (let i = 0; i < expected.length; i += 1) {
    if (expected[i] !== actual[i]) {
      failures.push(`${label}[${i}] mismatch: expected ${expected[i]}, got ${actual[i]}`);
    }
  }
}

function readArg(name) {
  const index = process.argv.indexOf(name);
  if (index < 0) return null;
  return process.argv[index + 1] ? resolve(process.argv[index + 1]) : null;
}

function readJson(file) {
  return JSON.parse(readFileSync(file, 'utf8'));
}
