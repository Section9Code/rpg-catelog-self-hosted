import { PLACEHOLDER_COVER, imageUrl } from './image-url';

describe('imageUrl', () => {
  it('prefixes stored paths with /files', () => {
    expect(imageUrl('images/a/a_thumb.webp')).toBe('/files/images/a/a_thumb.webp');
  });

  it('encodes each part of the path', () => {
    expect(imageUrl('images/a b/c#.png')).toBe('/files/images/a%20b/c%23.png');
  });

  it('returns the placeholder when there is no path', () => {
    expect(imageUrl(undefined)).toBe(PLACEHOLDER_COVER);
    expect(imageUrl('')).toBe(PLACEHOLDER_COVER);
  });

  it('leaves absolute URLs alone', () => {
    expect(imageUrl('/images/x.svg')).toBe('/images/x.svg');
    expect(imageUrl('https://example.com/x.png')).toBe('https://example.com/x.png');
  });
});
