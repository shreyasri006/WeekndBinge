import { describe, expect, it } from 'vitest';
import { findDuplicateRows, guessMapping, guessScale, normalizeRow, parseStatus } from '@/lib/csv-mapping';

describe('CSV import mapping', () => {
  it('guesses common export columns', () => {
    const m = guessMapping(['Name', 'Year', 'Rating', 'Watched Date', 'Tags', 'Notes']);
    expect(m.title).toBe('Name');
    expect(m.year).toBe('Year');
    expect(m.rating).toBe('Rating');
    expect(m.watchedOn).toBe('Watched Date');
    expect(m.tags).toBe('Tags');
    expect(m.notes).toBe('Notes');
  });
  it('detects a five-star scale', () => {
    expect(guessScale(['4.5', '3', '5', ''])).toBe(5);
    expect(guessScale(['8', '9.5'])).toBe(10);
    expect(guessScale(['80', '95'])).toBe(100);
  });
  it('normalizes a row and reports problems', () => {
    const r = normalizeRow({ Name: 'Parasite', Year: '2019', Rating: '4.5', Status: 'watched', Tags: 'thriller; korean' }, 0, { title: 'Name', year: 'Year', rating: 'Rating', status: 'Status', tags: 'Tags' }, 5);
    expect(r.rating).toBe(9);
    expect(r.status).toBe('completed');
    expect(r.tags).toEqual(['thriller', 'korean']);
    const bad = normalizeRow({ Name: '', Status: 'binged' }, 1, { title: 'Name', status: 'Status' }, 10);
    expect(bad.problems.length).toBe(2);
  });
  it('maps status vocabulary from other trackers', () => {
    expect(parseStatus('Plan to Watch')).toBe('plan_to_watch');
    expect(parseStatus('On-Hold')).toBe('on_hold');
    expect(parseStatus('Dropped')).toBe('dropped');
    expect(parseStatus('nope')).toBeNull();
  });
  it('flags duplicate rows inside one file', () => {
    const rows = [
      normalizeRow({ t: 'Drishyam', y: '2013' }, 0, { title: 't', year: 'y' }, 10),
      normalizeRow({ t: 'Drishyam', y: '2015' }, 1, { title: 't', year: 'y' }, 10),
      normalizeRow({ t: 'drishyam', y: '2013' }, 2, { title: 't', year: 'y' }, 10),
    ];
    expect([...findDuplicateRows(rows)]).toEqual([2]);
  });
});
