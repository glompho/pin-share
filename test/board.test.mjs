import assert from 'node:assert/strict';
import test from 'node:test';
import {
  boardHash,
  COLOURS,
  cleanNumber,
  cleanPersonalNote,
  cleanPins,
  colourFor,
  copyPins,
  decodeField,
  detectColour,
  detectNumber,
  encodeField,
  linkIsLong,
  linkLengthNotice,
  MAX_HASH,
  MAX_PERSONAL_NOTE,
  MAX_PINS,
  nextNumber,
  OFF_PISTE,
  OFF_PISTE_CODE,
  problemOrder,
  readBoard,
  readSelected,
  SCALE,
  samePinList,
  suggestedPinNumber,
} from '../src/board.mjs';
import { seeded } from '../test-support/seeded.mjs';

test('the circuit catalogue is complete', () => {
  assert.equal(SCALE, 10000);
  assert.equal(OFF_PISTE, 'Off-piste');
  assert.equal(OFF_PISTE_CODE, 'o');
  assert.equal(COLOURS.length, 9);
  assert.deepEqual(
    COLOURS.map((colour) => colour.id),
    ['blue', 'green', 'purple', 'red', 'irn-bru', 'mint', 'wasp', 'murple', 'yellow'],
  );
  assert.equal(
    COLOURS.map((colour) => colour.code).join(''),
    'bgprimwuy',
    'one unique single-letter section code per circuit',
  );
  for (const colour of COLOURS) {
    assert.ok(colour.label, `${colour.id} has a label`);
    assert.ok(colour.colours.length >= 1, `${colour.id} has at least one swatch colour`);
    assert.ok(colour.ink, `${colour.id} has an ink colour`);
  }
});

test('colourFor finds a circuit and rejects everything else', () => {
  assert.equal(colourFor('murple')?.label, 'Murple');
  assert.equal(colourFor('irn-bru')?.label, 'Irn Bru');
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

test('suggestedPinNumber starts fresh circuits, follows numbers and respects blanks', () => {
  /** @param {string|null} colour @param {string} number */
  const pin = (colour, number) => ({ colour, number });
  assert.equal(suggestedPinNumber([], 'green'), '1');
  assert.equal(suggestedPinNumber([], null), '');
  assert.equal(suggestedPinNumber([pin('green', '')], 'green'), '');
  assert.equal(suggestedPinNumber([pin('green', '7')], 'green'), '8');
  assert.equal(suggestedPinNumber([pin('green', '07')], 'green'), '08');
  assert.equal(suggestedPinNumber([pin('green', '7'), pin('green', '')], 'green'), '');
  assert.equal(suggestedPinNumber([pin('green', '7')], 'purple'), '1');
  assert.equal(suggestedPinNumber([pin('green', '7'), pin('purple', '')], 'purple'), '');
  assert.equal(suggestedPinNumber([pin('green', '')], null), '');
  assert.equal(suggestedPinNumber([pin(null, '3')], null), '4');
  assert.equal(suggestedPinNumber([pin(null, '3')], 'green'), '1');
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

test('readBoard decodes the compact per-circuit link', () => {
  assert.deepEqual(readBoard('#u=3xx,3my,o,Nice+crimp;3h0,3uw,p&g=2e4,4s8,,The+good+crimp&o=1,2,3&sel=1'), [
    { x: 0.5109, y: 0.4714, colour: 'murple', number: '24', caption: 'Nice crimp' },
    { x: 0.45, y: 0.5, colour: 'murple', number: '25', caption: '' },
    { x: 0.31, y: 0.62, colour: 'green', number: '', caption: 'The good crimp' },
    { x: 0.0001, y: 0.0002, colour: null, number: '3', caption: '' },
  ]);
  assert.deepEqual(readBoard('#u=3xx,3my,~007,Leading+zero'), [
    { x: 0.5109, y: 0.4714, colour: 'murple', number: '007', caption: 'Leading zero' },
  ]);
  assert.equal(readBoard('u=3xx,3my,o,Nice+crimp').length, 1, 'a hash without # still reads');
  assert.deepEqual(readBoard('#x=3xx,3my,o,Nope'), [], 'unknown section codes are ignored');
  assert.deepEqual(readBoard('#u=3xx,3my&g=3xx,'), [
    { x: 0.5109, y: 0.4714, colour: 'murple', number: '', caption: '' },
  ]);
});

test('readBoard still reads a legacy #pins= link', () => {
  assert.deepEqual(readBoard('#pins=5109,4714,murple,24,Nice+crimp'), [
    { x: 0.5109, y: 0.4714, colour: 'murple', number: '24', caption: 'Nice crimp' },
  ]);
  assert.equal(readBoard('pins=5109,4714').length, 1, 'a hash without # still reads');
});

test('readBoard clamps coordinates and drops unknown colours', () => {
  assert.deepEqual(readBoard('#pins=99999,-200,chartreuse'), [{ x: 1, y: 0, colour: null, number: '', caption: '' }]);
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
  assert.equal(boardHash([pin], 0), '#u=3xx,3my,o,Nice+crimp');
  assert.equal(boardHash([pin], 1), '#u=3xx,3my,o,Nice+crimp', 'a single pin has no sel');
});

test('boardHash groups pins into circuit sections and maps the selection', () => {
  const pins = [
    { x: 0.1, y: 0.2, colour: 'blue', number: '1', caption: '' },
    { x: 0.3, y: 0.4, colour: 'green', number: '', caption: 'note' },
    { x: 0.5, y: 0.6, colour: 'blue', number: '2', caption: 'second' },
    { x: 0.7, y: 0.8, colour: null, number: '', caption: '' },
  ];
  const hash = boardHash(pins, 2);
  assert.equal(hash, '#b=rs,1jk,1;3uw,4mo,2,second&g=2bc,334,,note&o=5eg,668&sel=1');
  const decoded = readBoard(hash);
  assert.deepEqual(
    decoded.map((pin) => [pin.colour, pin.number, pin.caption]),
    [
      ['blue', '1', ''],
      ['blue', '2', 'second'],
      ['green', '', 'note'],
      [null, '', ''],
    ],
  );
  assert.equal(readSelected(hash, decoded.length), 1);
  assert.deepEqual(decoded[1], pins[2], 'selected pin is the same pin after grouping');
});

test('a board round-trips through boardHash and readBoard', () => {
  const pins = [
    { x: 0.1234, y: 0.5678, colour: 'irn-bru', number: '009', caption: 'Crimp & 50% + “quotes” 😀' },
    { x: 0, y: 1, colour: null, number: '', caption: '' },
  ];
  const hash = boardHash(pins, 1);
  assert.match(hash, /#i=ya,4dq,~009,Crimp\+%26\+50%25\+%2B\+%E2%80%9Cquotes%E2%80%9D\+%F0%9F%98%80&o=0,7ps&sel=1$/);
  assert.deepEqual(readBoard(hash), pins);
  assert.equal(readSelected(hash, 2), 1);
});

test('linkIsLong measures the final URL', () => {
  assert.equal(linkIsLong('x'.repeat(MAX_HASH)), false);
  assert.equal(linkIsLong('x'.repeat(MAX_HASH + 1)), true);
  assert.equal(linkLengthNotice('x'.repeat(80)), 'Link length: 80 characters');
  assert.match(linkLengthNotice('x'.repeat(MAX_HASH + 1)), /^Long link: 4001 characters - some apps may truncate it$/);
});

test('cleanPins keeps only valid saved pins', () => {
  assert.deepEqual(cleanPins(null), []);
  assert.deepEqual(cleanPins('nope'), []);

  const cleaned = cleanPins([
    { x: 0.2, y: 0.3, colour: 'wasp', number: '07', caption: 'hi', done: true },
    { x: 2, y: -1, colour: 'nope', number: '12345', caption: 'x'.repeat(200), done: 'yes' },
    { x: 'bad', y: 0.1 },
    { x: 0.5, y: 0.5 },
  ]);
  assert.equal(cleaned.length, 3);
  assert.deepEqual(cleaned[0], { x: 0.2, y: 0.3, colour: 'wasp', number: '07', caption: 'hi', done: true });
  assert.deepEqual(cleaned[1], { x: 1, y: 0, colour: null, number: '1234', caption: 'x'.repeat(140) });
  assert.deepEqual(cleaned[2], { x: 0.5, y: 0.5, colour: null, number: '', caption: '' });
});

test('cleanPersonalNote normalises and caps local text', () => {
  assert.equal(cleanPersonalNote(null), '');
  assert.equal(cleanPersonalNote(42), '');
  assert.equal(cleanPersonalNote('  first\r\nsecond  '), 'first\nsecond');
  assert.equal(cleanPersonalNote('   \n  '), '');
  assert.equal(cleanPersonalNote('x'.repeat(MAX_PERSONAL_NOTE + 20)).length, MAX_PERSONAL_NOTE);
});

test('cleanPins keeps only a non-empty bounded local personal note', () => {
  const cleaned = cleanPins([
    { x: 0.2, y: 0.3, colour: 'blue', number: '1', caption: 'shared', personalNote: '  Beta\r\nSecond   ' },
    { x: 0.4, y: 0.5, personalNote: 'x'.repeat(MAX_PERSONAL_NOTE + 20) },
    { x: 0.6, y: 0.7, personalNote: '   ' },
    { x: 0.8, y: 0.9, personalNote: 42 },
  ]);
  assert.equal(cleaned[0].personalNote, 'Beta\nSecond');
  assert.equal(cleaned[1].personalNote?.length, MAX_PERSONAL_NOTE);
  assert.equal('personalNote' in cleaned[2], false);
  assert.equal('personalNote' in cleaned[3], false);
});

test('local done ticks and personal notes stay out of shared links', () => {
  const pin = { x: 0.5109, y: 0.4714, colour: 'murple', number: '24', caption: 'Nice crimp' };
  const local = { ...pin, done: true, personalNote: 'Private beta' };
  assert.equal(boardHash([local], 0), boardHash([pin], 0), 'local fields do not change the link');
  assert.equal(boardHash([local], 0), '#u=3xx,3my,o,Nice+crimp');
  const decoded = readBoard(boardHash([local], 0));
  assert.deepEqual(decoded, [pin], 'a link never carries local fields back');
});

test('cleanPins caps at 40 pins', () => {
  const many = Array.from({ length: MAX_PINS + 3 }, () => ({ x: 0.5, y: 0.5 }));
  assert.equal(cleanPins(many).length, MAX_PINS);
});

test('problemOrder keeps plan order and original indices by default', () => {
  const pins = [
    { x: 0.1, y: 0.1, colour: 'murple', number: '24', caption: '' },
    { x: 0.2, y: 0.2, colour: 'green', number: '7', caption: '' },
    { x: 0.3, y: 0.3, colour: null, number: '', caption: '' },
  ];
  const rows = problemOrder(pins);
  assert.deepEqual(
    rows.map((row) => [row.index, row.pin.number]),
    [
      [0, '24'],
      [1, '7'],
      [2, ''],
    ],
  );
  assert.equal(rows[0].pin, pins[0], 'rows carry the original pin objects');
});

test('problemOrder sorts by circuit order, number, then plan order', () => {
  const pins = [
    { x: 0.1, y: 0.1, colour: null, number: '2', caption: 'off-piste' },
    { x: 0.1, y: 0.1, colour: 'yellow', number: '', caption: 'yellow unnumbered' },
    { x: 0.1, y: 0.1, colour: 'blue', number: '', caption: 'blue unnumbered' },
    { x: 0.1, y: 0.1, colour: 'blue', number: '24', caption: 'blue 24' },
    { x: 0.1, y: 0.1, colour: 'green', number: '9', caption: 'green 9' },
    { x: 0.1, y: 0.1, colour: 'blue', number: '9', caption: 'blue 9' },
    { x: 0.1, y: 0.1, colour: null, number: '', caption: 'off-piste unnumbered' },
    { x: 0.1, y: 0.1, colour: 'blue', number: '9', caption: 'blue 9 second' },
  ];
  const rows = problemOrder(pins, { sort: 'circuit' });
  assert.deepEqual(
    rows.map((row) => row.pin.caption),
    [
      'blue 9',
      'blue 9 second',
      'blue 24',
      'blue unnumbered',
      'green 9',
      'yellow unnumbered',
      'off-piste',
      'off-piste unnumbered',
    ],
  );
  assert.deepEqual(
    rows.map((row) => row.index),
    [5, 7, 3, 2, 4, 1, 0, 6],
  );
});

test('problemOrder puts newly added pins first in recent order', () => {
  const pins = [
    { x: 0.1, y: 0.1, colour: 'blue', number: '1', caption: 'first' },
    { x: 0.2, y: 0.2, colour: 'green', number: '2', caption: 'second' },
    { x: 0.3, y: 0.3, colour: 'red', number: '3', caption: 'third' },
  ];
  assert.deepEqual(
    problemOrder(pins, { sort: 'recent' }).map((row) => row.index),
    [2, 1, 0],
  );
});

test('problemOrder composes circuit filter and hide done without losing indices', () => {
  const pins = [
    { x: 0.1, y: 0.1, colour: 'murple', number: '25', caption: '', done: true },
    { x: 0.2, y: 0.2, colour: 'green', number: '7', caption: '' },
    { x: 0.3, y: 0.3, colour: 'murple', number: '24', caption: '' },
    { x: 0.4, y: 0.4, colour: 'murple', number: '9', caption: '', done: true },
    { x: 0.5, y: 0.5, colour: 'blue', number: '1', caption: '' },
  ];
  const murple = problemOrder(pins, { circuit: 'murple', sort: 'circuit' });
  assert.deepEqual(
    murple.map((row) => [row.index, row.pin.number]),
    [
      [3, '9'],
      [2, '24'],
      [0, '25'],
    ],
  );
  const visible = problemOrder(pins, { circuit: 'murple', hideDone: true, sort: 'recent' });
  assert.deepEqual(
    visible.map((row) => row.index),
    [2],
  );
  assert.deepEqual(problemOrder(pins, { circuit: 'off-piste' }), []);
  assert.deepEqual(
    problemOrder(pins, { hideDone: true, sort: 'recent' }).map((row) => row.index),
    [4, 2, 1],
  );
});

test('copyPins returns an independent shallow copy', () => {
  const source = [{ x: 0.2, y: 0.3, colour: 'blue', number: '4', caption: 'Original' }];
  const copy = copyPins(source);
  assert.notEqual(copy, source);
  assert.notEqual(copy[0], source[0]);
  assert.deepEqual(copy, source);
  copy[0].caption = 'Changed';
  assert.equal(source[0].caption, 'Original');
});

test('samePinList compares shared pin identity and ignores local-only fields', () => {
  const source = [{ x: 0.2, y: 0.3, colour: 'red', number: '7', caption: 'Crimp' }];
  assert.equal(samePinList(source, [{ ...source[0], done: true, personalNote: 'Private' }]), true);
  assert.equal(samePinList(source, [{ ...source[0], caption: 'Other' }]), false);
  assert.equal(samePinList(source, [...source, { ...source[0] }]), false);
});

/* Property-style checks over deterministic random boards: any board that can
   exist in a link must survive boardHash → readBoard unchanged, and parsing
   random garbage must always settle to pins that are themselves stable. */
test('random boards round-trip through boardHash and readBoard', () => {
  const random = seeded(0x51a7c0de);
  /**
   * @template T
   * @param {T[]} list
   * @returns {T}
   */
  const pick = (list) => list[Math.floor(random() * list.length)];
  const captionChars = ['a', 'Z', ' ', '-', '+', '%', '&', '=', ';', ',', '#', '?', '<', '>', 'é', '😀', '中'];
  const colours = [...COLOURS.map((colour) => colour.id), null];
  const numbers = ['', '0', '7', '24', '007', '9999'];

  for (let round = 0; round < 250; round += 1) {
    const count = 1 + Math.floor(random() * 12);
    const pins = Array.from({ length: count }, () => {
      const number = pick(numbers);
      let caption = '';
      const length = Math.floor(random() * 18);
      for (let i = 0; i < length; i += 1) caption += pick(captionChars);
      caption = caption.trim();
      return {
        x: Math.floor(random() * (SCALE + 1)) / SCALE,
        y: Math.floor(random() * (SCALE + 1)) / SCALE,
        colour: pick(colours),
        number,
        caption,
      };
    });
    const selected = Math.floor(random() * count);
    const hash = boardHash(pins, selected);
    const decoded = readBoard(hash);
    /** @type {Map<string|null, typeof pins>} */
    const groups = new Map();
    for (const pin of pins) {
      const key = pin.colour;
      const group = groups.get(key);
      if (group) group.push(pin);
      else groups.set(key, [pin]);
    }
    const expected = [...groups.values()].flat();
    assert.deepEqual(decoded, expected, `round ${round}: ${hash}`);
    const decodedSelected = readSelected(hash, decoded.length);
    assert.ok(decodedSelected !== null);
    assert.deepEqual(decoded[decodedSelected], pins[selected], `selection round ${round}`);
    assert.equal(boardHash(decoded, decodedSelected), hash, `hash is stable round ${round}`);
    assert.deepEqual(cleanPins(pins), pins, `saved copy matches round ${round}`);
  }
});

test('random link text parses to stable, in-range pins', () => {
  const random = seeded(0xbad1eaf);
  const chars = '0123456789,-;,&=%+#?é😀<>abcXYZ _';
  const keys = ['b', 'g', 'p', 'r', 'i', 'm', 'w', 'u', 'y', 'o', 'x', 'pins'];
  for (let round = 0; round < 250; round += 1) {
    let text = '';
    const length = Math.floor(random() * 80);
    for (let i = 0; i < length; i += 1) text += chars[Math.floor(random() * chars.length)];
    const key = keys[Math.floor(random() * keys.length)];
    const hash = `#${key}=${text}${random() < 0.4 ? `&sel=${Math.floor(random() * 50)}` : ''}`;
    const pins = readBoard(hash);
    assert.ok(pins.length <= MAX_PINS);
    for (const pin of pins) {
      assert.ok(pin.x >= 0 && pin.x <= 1, `x in range: ${pin.x}`);
      assert.ok(pin.y >= 0 && pin.y <= 1, `y in range: ${pin.y}`);
      assert.ok(pin.colour === null || colourFor(pin.colour), `known colour: ${pin.colour}`);
      assert.ok(pin.number.length <= 4 && pin.caption.length <= 140);
    }
    const selected = readSelected(hash, pins.length);
    assert.ok(selected === null || (selected >= 0 && selected < pins.length));
    if (pins.length) {
      assert.deepEqual(readBoard(boardHash(pins, selected ?? 0)), pins, `re-encoded parse round ${round}`);
    }
  }
});
