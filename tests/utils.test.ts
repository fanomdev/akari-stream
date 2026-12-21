import { describe, expect, it } from 'vitest';
import {
  formatDate,
  formatRuntime,
  formatSeconds,
  isHttpUrl,
  pageHref,
  parseKind,
  parseProgressKey,
  progressKey,
  safeNextPath,
  scoreLabel,
  stripHtml,
  truncate,
  youtubeVideoId,
} from '../src/lib/utils';

describe('progress keys', () => {
  it('round-trips ids and source ids containing separators and spaces', () => {
    const id = 'ia-sintel:director cut/part 1';
    const sourceId = 'src:one/two?x=1&y=2';
    const key = progressKey({ kind: 'movie', id }, 3, sourceId);
    expect(key.startsWith('movie:')).toBe(true);
    expect(parseProgressKey(key)).toEqual({ kind: 'movie', id, episode: 3, sourceId });
  });

  it('defaults to episode 1 and the default source', () => {
    expect(parseProgressKey(progressKey({ kind: 'anime', id: '21' }))).toEqual({
      kind: 'anime',
      id: '21',
      episode: 1,
      sourceId: 'default',
    });
  });

  it('rejects malformed keys', () => {
    expect(parseProgressKey('')).toBeNull();
    expect(parseProgressKey('movie:ia-sintel:e1')).toBeNull();
    expect(parseProgressKey('book:1:e1:default')).toBeNull();
    expect(parseProgressKey('movie:1:x1:default')).toBeNull();
    expect(parseProgressKey('movie:1:e-1:default')).toBeNull();
    expect(parseProgressKey('movie::e1:default')).toBeNull();
    expect(parseProgressKey('movie:%E0%A4%A:e1:default')).toBeNull();
  });

  it('keeps episode 0 (specials/trailers) parseable', () => {
    expect(parseProgressKey('anime:21:e0:default')?.episode).toBe(0);
  });
});

describe('stripHtml', () => {
  it('turns breaks and paragraphs into newlines and decodes common entities', () => {
    const html = '<p>Line&nbsp;one<br/>Line &amp; two</p><p>&quot;Quoted&quot; &#39;text&#39; &lt;ok&gt; &hellip; &mdash; &ndash;</p>';
    expect(stripHtml(html)).toBe('Line one\nLine & two\n"Quoted" \'text\' <ok> … — –');
  });

  it('handles empty and missing input', () => {
    expect(stripHtml()).toBe('');
    expect(stripHtml(null)).toBe('');
    expect(stripHtml('  <b>Hi</b>  ')).toBe('Hi');
  });
});

describe('safeNextPath', () => {
  it('allows same-origin paths with query strings', () => {
    expect(safeNextPath('/watchlist?tab=history')).toBe('/watchlist?tab=history');
    expect(safeNextPath('/anime/21')).toBe('/anime/21');
  });

  it('rejects absolute, protocol-relative, backslash and control-character URLs', () => {
    expect(safeNextPath('https://evil.example')).toBe('/');
    expect(safeNextPath('//evil.example')).toBe('/');
    expect(safeNextPath('/\\evil.example')).toBe('/');
    expect(safeNextPath('/ok\nLocation: https://evil.example')).toBe('/');
    expect(safeNextPath('/ok\u0000')).toBe('/');
    expect(safeNextPath('javascript:alert(1)')).toBe('/');
    expect(safeNextPath('')).toBe('/');
    expect(safeNextPath(null)).toBe('/');
  });

  it('uses the provided fallback', () => {
    expect(safeNextPath('https://evil.example', '/profile')).toBe('/profile');
  });
});

describe('isHttpUrl', () => {
  it('accepts only http and https URLs', () => {
    expect(isHttpUrl('https://archive.org/download/a/b.mp4')).toBe(true);
    expect(isHttpUrl('http://example.com')).toBe(true);
    expect(isHttpUrl('javascript:alert(1)')).toBe(false);
    expect(isHttpUrl('data:text/html,hi')).toBe(false);
    expect(isHttpUrl('ftp://example.com')).toBe(false);
    expect(isHttpUrl('not a url')).toBe(false);
    expect(isHttpUrl(null)).toBe(false);
    expect(isHttpUrl(undefined)).toBe(false);
  });
});

describe('youtubeVideoId', () => {
  it('extracts ids from common YouTube URL shapes', () => {
    expect(youtubeVideoId('https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(youtubeVideoId('https://youtu.be/dQw4w9WgXcQ?t=10')).toBe('dQw4w9WgXcQ');
    expect(youtubeVideoId('https://m.youtube.com/shorts/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(youtubeVideoId('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(youtubeVideoId('https://youtube.com/live/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
  });

  it('rejects other hosts and invalid ids', () => {
    expect(youtubeVideoId('https://notyoutube.com/watch?v=dQw4w9WgXcQ')).toBeNull();
    expect(youtubeVideoId('https://www.youtube.com/watch?v=short')).toBeNull();
    expect(youtubeVideoId('https://www.youtube.com/watch')).toBeNull();
    expect(youtubeVideoId('https://youtu.be/dQw4w9WgXcQ/extra')).toBeNull();
    expect(youtubeVideoId('javascript:alert(1)')).toBeNull();
  });
});

describe('formatting helpers', () => {
  it('formats runtime', () => {
    expect(formatRuntime(null)).toBeNull();
    expect(formatRuntime(0)).toBeNull();
    expect(formatRuntime(45)).toBe('45 min');
    expect(formatRuntime(60)).toBe('1h');
    expect(formatRuntime(125)).toBe('2h 5m');
  });

  it('formats seconds', () => {
    expect(formatSeconds(0)).toBe('0:00');
    expect(formatSeconds(65.9)).toBe('1:05');
    expect(formatSeconds(3661)).toBe('1:01:01');
    expect(formatSeconds(Number.NaN)).toBe('0:00');
    expect(formatSeconds(-5)).toBe('0:00');
  });

  it('formats dates in UTC and rejects invalid values', () => {
    expect(formatDate('2024-03-05T23:30:00-02:00')).toBe('Mar 6, 2024');
    expect(formatDate('not a date')).toBeNull();
    expect(formatDate()).toBeNull();
  });

  it('truncates, labels scores, parses kinds and builds page links', () => {
    expect(truncate('hello world', 8)).toBe('hello w…');
    expect(truncate('short', 10)).toBe('short');
    expect(scoreLabel(84)).toBe('8.4');
    expect(scoreLabel(8.4)).toBe('8.4');
    expect(scoreLabel(0)).toBeNull();
    expect(parseKind('anime')).toBe('anime');
    expect(parseKind('movie')).toBe('movie');
    expect(parseKind('all')).toBeNull();
    expect(parseKind(undefined)).toBeNull();
    expect(pageHref('/search', { q: 'naruto', page: 1, kind: 'anime', genre: '' })).toBe('/search?q=naruto&kind=anime');
    expect(pageHref('/search', { page: 2 })).toBe('/search?page=2');
    expect(pageHref('/search', {})).toBe('/search');
  });
});
