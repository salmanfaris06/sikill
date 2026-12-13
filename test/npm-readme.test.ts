import { expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { planPatch } from '../scripts/npm-readme';

const bytes = Buffer.from('published launcher');
const release = {
  dist: {
    tarball: 'https://registry.npmjs.org/sikill/-/sikill-1.2.9.tgz',
    integrity: `sha512-${createHash('sha512').update(bytes).digest('base64')}`
  },
};
const data = { 'dist-tags': { latest: '1.2.9' }, versions: { '1.2.9': release }, readme: '# Sikill\n' };
const changed = Buffer.from('# Sikill\n\nRun with Bun.\n');

test('skip an identical README even when the next version is reserved', () => {
  expect(planPatch(data, Buffer.from(data.readme), '1.2.10', bytes)).toBeUndefined();
});

test('a README edit advances the published patch, not the checkout version', () => {
  expect(planPatch(data, changed, '1.2.3', bytes)).toBe('1.2.10');
});

test('do not repackage a modified launcher or take a native release version', () => {
  expect(() => planPatch(data, changed, '1.2.3', Buffer.from('modified'))).toThrow('SHA-512');
  expect(() => planPatch(data, changed, '1.2.10', bytes)).toThrow('reserved');
  const published = { ...data, versions: { ...data.versions, '1.2.10': release } };
  expect(() => planPatch(published, changed, '1.2.3', bytes)).toThrow('already published');
});
