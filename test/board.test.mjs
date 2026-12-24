import test from 'node:test';
import assert from 'node:assert/strict';

import {
  SCALE,
  MAX_PINS,
  MAX_HASH,
  OFF_PISTE,
  COLOURS,
  colourFor,
  cleanNumber,
  nextNumber,
  detectColour,
  detectNumber,
  encodeField,
  decodeField,
  readBoard,
  readSelected,
  boardHash,
  cleanPins,
  linkIsLong,
} from '../src/board.mjs';

test('the circuit catalogue is complete', () => {
  assert.equal(SCALE, 10000);
  assert.equal(OFF_PISTE, 'Off-piste');
  assert.equal(COLOURS.length, 9);
  assert.deepEqual(
    COLOURS.map((colour) => colour.id),
    ['blue', 'green', 'purple', 'red', 'irn-bru', 'mint', 'wasp', 'murple', 'yellow'],
  );
  for (const colour of COLOURS) {
    assert.ok(colour.label, `${colour.id} has a label`);
    assert.ok(colour.colours.length >= 1, `${colour.id} has at least one swatch colour`);
    assert.ok(colour.ink, `${colour.id} has an ink colour`);
  }
});

test('colourFor finds a circuit and rejects everything else', () => {
  assert.equal(colourFor('murple').label, 'Murple');
  assert.equal(colourFor('irn-bru').label, 'Irn Bru');
  assert.equal(colourFor('nope'), null);
  assert.equal(colourFor(''), null);
  assert.equal(colourFor(undefined), null);
});

test('cleanNumber keeps at most four digits', () => {
  assert.equal(cleanNumber('12a3'), '123');
  assert.equal(cleanNumber('12345'), '1234');
  assert.equal(cleanNumber('007'), '007');
  assert.equal(cleanNumber(24), '24');
  assert.equal(cleanNumber(''), '');
  assert.equal(cleanNumber('abc'), '');
});

test('nextNumber continues a circuit, keeping leading zeros', () => {
  assert.equal(nextNumber('24'), '25');
  assert.equal(nextNumber('7'), '8');
  assert.equal(nextNumber('009'), '010');
  assert.equal(nextNumber('099'), '100');
  assert.equal(nextNumber('9999'), '9999');
  assert.equal(nextNumber(''), '');
});

test('detectColour reads a circuit out of the note', () => {
  assert.equal(detectColour('Irn Bru 24 with the hard side pull move'), 'irn-bru');
  assert.equal(detectColour('irnbru 12'), 'irn-bru');
  assert.equal(detectColour('the blue circuit'), 'blue');
  assert.equal(detectColour('Murple'), 'murple');
  assert.equal(detectColour('yellow and mint'), 'yellow');
  assert.equal(detectColour('rainbow'), null);
  assert.equal(detectColour('no colours here'), null);
  assert.equal(detectColour(''), null);
});

test('detectNumber takes the first number, capped at four digits', () => {
  assert.equal(detectNumber('Irn Bru 24 with the hard side pull move'), '24');
  assert.equal(detectNumber('007'), '007');
  assert.equal(detectNumber('123456'), '1234');
  assert.equal(detectNumber('no digits'), '');
  assert.equal(detectNumber(''), '');
});

test('caption fields round-trip through encode/decode', () => {
  assert.equal(encodeField('nice crimp'), 'nice+crimp');
  assert.equal(decodeField('nice+crimp'), 'nice crimp');
  assert.equal(decodeField('a%20b'), 'a b');

  const tricky = 'Crimp <b>not bold</b> & 50% + “quotes” 😀';
  assert.equal(decodeField(encodeField(tricky)), tricky);
  assert.equal(decodeField('%E0%A4%A'), '', 'malformed escape decodes to empty');
});

test('readBoard decodes a shared link', () => {
  assert.deepEqual(readBoard('#pins=5109,4714,murple,24,Nice+crimp'), [
    { x: 0.5109, y: 0.4714, colour: 'murple', number: '24', caption: 'Nice crimp' },
  ]);
  assert.equal(readBoard('pins=5109,4714').length, 1, 'a hash without # still reads');
});

test('readBoard clamps coordinates and drops unknown colours', () => {
  assert.deepEqual(readBoard('#pins=99999,-200,chartreuse'), [
    { x: 1, y: 0, colour: null, number: '', caption: '' },
  ]);
});

test('readBoard ignores malformed input', () => {
  assert.deepEqual(readBoard(''), []);
  assert.deepEqual(readBoard('#'), []);
  assert.deepEqual(readBoard('#pins='), []);
  assert.deepEqual(readBoard('#other=1'), []);
  assert.equal(readBoard('#pins=5109').length, 0, 'a tuple needs x and y');
  assert.equal(readBoard('#pins=abc,def').length, 0, 'coordinates must be numbers');
  assert.equal(readBoard('#pins=5109,4714;5109,4714').length, 2);
});

test('readBoard accepts only decimal integer coordinates', () => {
  assert.equal(readBoard('#pins=,4714').length, 0, 'blank x is not zero');
  assert.equal(readBoard('#pins=5109,').length, 0, 'blank y is not zero');
  assert.equal(readBoard('#pins=0x10,0x20').length, 0, 'hex is not the link format');
  assert.equal(readBoard('#pins=1e3,2e3').length, 0, 'exponent notation is not the link format');
  assert.equal(readBoard('#pins=12.5,47.5').length, 0, 'fractions are not the link format');
  assert.equal(readBoard('#pins=+5109,4714').length, 0, 'a leading plus is not the link format');
  assert.equal(readBoard('#pins=5109 ,4714').length, 0, 'whitespace is not part of the coordinate');
  assert.equal(readBoard('#pins=0000,-200').length, 1, 'zero-padded and negative integers still parse');
});

test('readBoard caps the board at 40 pins', () => {
  const many = Array.from({ length: MAX_PINS + 5 }, (_, i) => `${i},${i},blue,${i},`).join(';');
  assert.equal(readBoard(`#pins=${many}`).length, MAX_PINS);
});

test('readBoard caps a note at 140 characters', () => {
  const pins = readBoard(`#pins=1,2,blue,,${'y'.repeat(200)}`);
  assert.equal(pins[0].caption.length, 140);
});

test('readSelected reads the optional selection', () => {
  assert.equal(readSelected('', 0), null);
  assert.equal(readSelected('#pins=1,2', 0), null);
  assert.equal(readSelected('#pins=1,2', 1), 0);
  assert.equal(readSelected('#pins=1,2&sel=2', 3), 2);
  assert.equal(readSelected('#pins=1,2&sel=0', 3), 0);
  assert.equal(readSelected('#pins=1,2&sel=9', 3), 0, 'out-of-range falls back to the first');
});

test('boardHash omits the selection for the first pin', () => {
  const pin = { x: 0.5109, y: 0.4714, colour: 'murple', number: '24', caption: 'Nice crimp' };
  assert.equal(boardHash([pin], 0), '#pins=5109,4714,murple,24,Nice+crimp');
  assert.equal(boardHash([pin], 1), '#pins=5109,4714,murple,24,Nice+crimp', 'a single pin has no sel');
});

test('a board round-trips through boardHash and readBoard', () => {
  const pins = [
    { x: 0.1234, y: 0.5678, colour: 'irn-bru', number: '009', caption: 'Crimp & 50% + “quotes” 😀' },
    { x: 0, y: 1, colour: null, number: '', caption: '' },
  ];
  const hash = boardHash(pins, 1);
  assert.match(hash, /;0,10000,,,&sel=1$/);
  assert.match(hash, /&sel=1$/);
  assert.deepEqual(readBoard(hash), pins);
  assert.equal(readSelected(hash, 2), 1);
});

test('linkIsLong measures the final URL', () => {
  assert.equal(linkIsLong('x'.repeat(MAX_HASH)), false);
  assert.equal(linkIsLong('x'.repeat(MAX_HASH + 1)), true);
});

test('cleanPins keeps only valid saved pins', () => {
  assert.deepEqual(cleanPins(null), []);
  assert.deepEqual(cleanPins('nope'), []);

  const cleaned = cleanPins([
    { x: 0.2, y: 0.3, colour: 'wasp', number: '07', caption: 'hi' },
    { x: 2, y: -1, colour: 'nope', number: '12345', caption: 'x'.repeat(200) },
    { x: 'bad', y: 0.1 },
    { x: 0.5, y: 0.5 },
  ]);
  assert.equal(cleaned.length, 3);
  assert.deepEqual(cleaned[0], { x: 0.2, y: 0.3, colour: 'wasp', number: '07', caption: 'hi' });
  assert.deepEqual(cleaned[1], { x: 1, y: 0, colour: null, number: '1234', caption: 'x'.repeat(140) });
  assert.deepEqual(cleaned[2], { x: 0.5, y: 0.5, colour: null, number: '', caption: '' });
});

test('cleanPins caps at 40 pins', () => {
  const many = Array.from({ length: MAX_PINS + 3 }, () => ({ x: 0.5, y: 0.5 }));
  assert.equal(cleanPins(many).length, MAX_PINS);
});
