// G16 presentation check. Read the HTML emitted by markdown-it for the
// pinned Graph proposal. Checking Markdown source alone misses split cells.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(0, 'utf8');
const tables = [...html.matchAll(/<table>([\s\S]*?)<\/table>/g)]
  .map(match => match[1]).filter(table => table.includes('<th>Predicate examples</th>'));
assert.equal(tables.length, 1, 'Expected one rendered predicate table');
const headings = [...tables[0].matchAll(/<th>([\s\S]*?)<\/th>/g)].map(cell => cell[1].trim());
assert.deepEqual(headings, ['Declaration example', 'Predicate examples', 'Meaning']);
const rows = [...tables[0].matchAll(/<tr>([\s\S]*?)<\/tr>/g)]
  .map(row => [...row[1].matchAll(/<td>([\s\S]*?)<\/td>/g)].map(cell => cell[1].trim()))
  .filter(cells => cells[0] === 'Social profile');
assert.deepEqual(rows, [[
  'Social profile',
  '<code>|knows|</code>, <code>|follows|</code>',
  'Symbol vocabulary',
]]);
console.log('G16 rendered predicate examples retain both symbol literals in one cell');
