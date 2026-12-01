import { expect, test } from 'bun:test';
import { eventsFromIcs, type CalendarEvent, type DescriptionPart } from './events';
import { eventDescription } from './event-description';

const NOW = new Date('2026-12-01T15:00:00Z');

/** College Station Birth Boot Camp DESCRIPTION, copied from the public iCal feed. */
const BOOT_CAMP =
  '<em>This class has everything!</em> Join Cassian Schulz for 10 weeks\\, once a week\\, as we work through everything from pain medication risk and benefits\\, healthy pregnancy choices\\, choosing your birth location and team\\, the stages of labor\\, initial postpartum\\, and more. This class comes with a breastfeeding component and “life with your new baby” section. <em>$395 per family\\, </em><a href="https://www.birthwithcassian.com/register"><u><em>register here</em></u></a><em>.\u00a0</em>';

const BOOT_CAMP_TEXT =
  'This class has everything! Join Cassian Schulz for 10 weeks, once a week, as we work through everything from pain medication risk and benefits, healthy pregnancy choices, choosing your birth location and team, the stages of labor, initial postpartum, and more. This class comes with a breastfeeding component and “life with your new baby” section. $395 per family, register here.';

/** College Station Pajama Day DESCRIPTION, copied from the public iCal feed. */
const PAJAMA =
  'Join us for our favorite day of the year! Along with receiving a great adjustment to get you through the crazy holiday season\\, enjoy Christmas movies\\, organic popcorn\\, and a special treat for the kiddos! PJs are optional\\, but our whole staff will be wearing them! Book your appointment here: <a href="https://VFC.janeapp.com" target="_blank">VFC.janeapp.com</a>';

const PAJAMA_TEXT =
  'Join us for our favorite day of the year! Along with receiving a great adjustment to get you through the crazy holiday season, enjoy Christmas movies, organic popcorn, and a special treat for the kiddos! PJs are optional, but our whole staff will be wearing them! Book your appointment here: VFC.janeapp.com';

function calendar(description: string, summary = 'Sample event'): string {
  return [
    'BEGIN:VCALENDAR',
    'X-WR-TIMEZONE:America/Chicago',
    'BEGIN:VEVENT',
    'UID:desc-fixture@example.com',
    'DTSTART;TZID=America/Chicago:20261215T090000',
    'DTEND;TZID=America/Chicago:20261215T103000',
    `SUMMARY:${summary}`,
    `DESCRIPTION:${description}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
}

function described(description: string, summary = 'Sample event'): CalendarEvent {
  const events = eventsFromIcs(calendar(description, summary), 30, NOW);
  expect(events).toHaveLength(1);
  const event = events[0];
  if (!event) throw new Error('missing event');
  return event;
}

function expectRuns(event: { description: string; descriptionParts: DescriptionPart[] }) {
  expect(event.descriptionParts.map((part) => part.text).join('')).toBe(event.description);
  const allowed = new Set(['text', 'href', 'italic', 'strong']);
  for (const part of event.descriptionParts) {
    expect(part.text.length).toBeGreaterThan(0);
    for (const key of Object.keys(part)) expect(allowed.has(key)).toBe(true);
    if (part.href) {
      expect(part.href).toMatch(/^https?:\/\//);
      expect(part.href).not.toMatch(/javascript|data:|vbscript|ftp:|mailto:/i);
    }
  }
}

/** The previous tag stripper, kept here so the visible words do not drift. */
function legacyPlain(value: string): string {
  return value
    .replace(/\\n/gi, '\n')
    .replace(/\\,/g, ',')
    .replace(/\\;/g, ';')
    .replace(/\\\\/g, '\\')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>\s*<p[^>]*>/gi, '\n\n')
    .replace(/<\/?p[^>]*>/gi, '')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

test('links the College Station Birth Boot Camp register anchor', () => {
  const event = described(BOOT_CAMP, 'Birth Boot Camp');
  expectRuns(event);
  expect(event.description).toBe(BOOT_CAMP_TEXT);
  expect(event.description).toBe(legacyPlain(BOOT_CAMP));
  expect(event.description).not.toContain('birthwithcassian');
  expect(event.description).not.toContain('<');
  expect(event.descriptionParts[0]).toEqual({ text: 'This class has everything!', italic: true });
  expect(event.descriptionParts.find((part) => part.text === 'register here')).toEqual({
    text: 'register here',
    href: 'https://www.birthwithcassian.com/register',
    italic: true,
  });
  expect(event.descriptionParts.some((part) => part.italic && part.text.startsWith('$395 per family,'))).toBe(true);
  expect(event.description.endsWith('register here.')).toBe(true);
  expect(event.title).toBe('Birth Boot Camp');
  expect(event.allDay).toBe(false);
  expect(event.id).toBe('event-1');
  expect(event.dateLabel).toBe('Tuesday, December 15, 2026');
  expect(event.timeLabel).toMatch(/^9:00\sAM–10:30\sAM$/);
  expect(event.start).toBe('2026-12-15T15:00:00.000Z');
  expect(event.end).toBe('2026-12-15T16:30:00.000Z');
});

test('links the College Station Pajama Day domain', () => {
  const event = described(PAJAMA, 'Pajama Day at Vitality');
  expectRuns(event);
  expect(event.description).toBe(PAJAMA_TEXT);
  expect(event.description).toBe(legacyPlain(PAJAMA));
  expect(event.description.endsWith('Book your appointment here: VFC.janeapp.com')).toBe(true);
  expect(event.description).not.toContain('<');
  expect(event.description).not.toContain('target');
  expect(event.descriptionParts.find((part) => part.text === 'VFC.janeapp.com')).toEqual({
    text: 'VFC.janeapp.com',
    href: 'https://VFC.janeapp.com',
  });
  expect(event.title).toBe('Pajama Day at Vitality');
});

test('keeps escaped newlines from the calendar feed', () => {
  const event = described('Line one\\nLine two\\n\\nLine four');
  expect(event.description).toBe('Line one\nLine two\n\nLine four');
  expect(event.descriptionParts).toEqual([{ text: 'Line one\nLine two\n\nLine four' }]);
});

test('keeps schedule fields when a description gains links', () => {
  const plain = described('Just a class.', 'Birth Boot Camp');
  const linked = described(BOOT_CAMP, 'Birth Boot Camp');
  expect(linked.title).toBe(plain.title);
  expect(linked.start).toBe(plain.start);
  expect(linked.end).toBe(plain.end);
  expect(linked.allDay).toBe(plain.allDay);
  expect(linked.dateLabel).toBe(plain.dateLabel);
  expect(linked.timeLabel).toBe(plain.timeLabel);
  expect(plain.description).toBe('Just a class.');
  expect(plain.descriptionParts).toEqual([{ text: 'Just a class.' }]);
});

test('does not link javascript or other non-http hrefs', () => {
  const event = described(
    [
      'Before <a href="javascript:alert(1)">click me</a>',
      '<a href="JAVASCRIPT:alert(1)">again</a>',
      '<a href="javascript&#58;alert(1)">encoded</a>',
      '<a href="&#106;avascript:alert(1)">numeric</a>',
      '<a href="data:text/html,hi">data</a>',
      '<a href="vbscript:msgbox(1)">vb</a>',
      '<a href="ftp://files.example.com/a">file</a>',
      '<a href="mailto:info@example.com">mail</a>',
      '<a href="//evil.example/x">proto</a>',
      '<a href="javascript:alert(1)">https://example.com</a>',
      '<a href="https://www.birthwithcassian.com/register" onclick="alert(1)" style="color:red">ok</a>',
    ].join(' '),
  );
  expectRuns(event);
  expect(event.description).toBe(
    'Before click me again encoded numeric data vb file mail proto https://example.com ok',
  );
  expect(event.descriptionParts.filter((part) => part.href)).toEqual([
    { text: 'ok', href: 'https://www.birthwithcassian.com/register' },
  ]);
  expect(JSON.stringify(event.descriptionParts)).not.toMatch(/javascript|data:|vbscript|ftp:|mailto:|onclick/i);
});

test('links bare http(s) URLs, www hosts, and domain text', () => {
  const result = eventDescription(
    'Register at https://www.birthwithcassian.com/register, or www.example.com, or VFC.janeapp.com today. Also http://example.com/a and HTTPS://Example.COM/Path.',
  );
  expectRuns({ description: result.text, descriptionParts: result.parts });
  expect(result.parts.filter((part) => part.href)).toEqual([
    {
      text: 'https://www.birthwithcassian.com/register',
      href: 'https://www.birthwithcassian.com/register',
    },
    { text: 'www.example.com', href: 'https://www.example.com' },
    { text: 'VFC.janeapp.com', href: 'https://VFC.janeapp.com' },
    { text: 'http://example.com/a', href: 'http://example.com/a' },
    { text: 'HTTPS://Example.COM/Path', href: 'https://Example.COM/Path' },
  ]);
  expect(result.text).toBe(
    'Register at https://www.birthwithcassian.com/register, or www.example.com, or VFC.janeapp.com today. Also http://example.com/a and HTTPS://Example.COM/Path.',
  );
});

test('leaves emails, filenames, and ordinary sentences unlinked', () => {
  const result = eventDescription(
    'Email info@vitalityfamilychiropractic.com about notes.pdf today. Dr. Smith arrives at 3.30.',
  );
  expect(result.text).toBe(
    'Email info@vitalityfamilychiropractic.com about notes.pdf today. Dr. Smith arrives at 3.30.',
  );
  expect(result.parts.every((part) => !part.href)).toBe(true);
});

test('keeps line breaks and strips unsafe markup', () => {
  expect(eventDescription('First line<br>Second line<br />Third</p><p>Fourth').text).toBe(
    'First line\nSecond line\nThird\n\nFourth',
  );
  expect(eventDescription('<p>First</p><p>Second</p>').text).toBe('First\n\nSecond');
  expect(eventDescription('Hello&nbsp;there &amp; friends').text).toBe('Hello there & friends');
  expect(eventDescription('Bring water.\\nSee you there.').text).toBe('Bring water.\\nSee you there.');
  const cleaned = eventDescription(
    '<script>alert(1)</script>Hello<img src=x onerror=alert(1)><!-- <a href="javascript:alert(1)">x</a> -->',
  );
  expect(cleaned.text).toBe('Hello');
  expect(cleaned.parts).toEqual([{ text: 'Hello' }]);
  expect(eventDescription('<a target="_blank" rel="noopener" href="https://example.com/a">go</a>').parts).toEqual([
    { text: 'go', href: 'https://example.com/a' },
  ]);
  const wrapped = eventDescription('See (https://example.com/a).');
  expect(wrapped.text).toBe('See (https://example.com/a).');
  expect(wrapped.parts.filter((part) => part.href)).toEqual([
    { text: 'https://example.com/a', href: 'https://example.com/a' },
  ]);
});

test('keeps emphasis as flags on the text runs', () => {
  expect(eventDescription('<em>This class has everything!</em> Yes <strong>Note</strong>').parts).toEqual([
    { text: 'This class has everything!', italic: true },
    { text: ' Yes ' },
    { text: 'Note', strong: true },
  ]);
  const broken = eventDescription('Book here:<br>https://example.com/a');
  expect(broken.text).toBe('Book here:\nhttps://example.com/a');
  expect(broken.parts.filter((part) => part.href)).toEqual([
    { text: 'https://example.com/a', href: 'https://example.com/a' },
  ]);
});
