import { KIND_LABELS, driveFileUrl, formatBytes } from './library-labels';

describe('library labels', () => {
  it('names every kind', () => {
    expect(KIND_LABELS.adventure_module).toBe('Adventure');
    expect(KIND_LABELS.handout_or_sheet).toBe('Handout or sheet');
  });

  it('formats sizes', () => {
    expect(formatBytes(500)).toBe('500 B');
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(formatBytes(25 * 1024 * 1024)).toBe('25 MB');
    expect(formatBytes(3 * 1024 ** 4)).toBe('3072 GB');
  });

  it('links to a Drive file', () => {
    expect(driveFileUrl('a b')).toBe('https://drive.google.com/file/d/a%20b/view');
  });
});
