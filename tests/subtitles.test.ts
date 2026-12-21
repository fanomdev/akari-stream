import { describe, expect, it } from 'vitest';
import { MAX_SUBTITLE_BYTES, SubtitleError, toWebVtt, validateSubtitleSource } from '../src/lib/subtitles';

function rejection(fn: () => unknown): SubtitleError {
  try {
    fn();
  } catch (error) {
    expect(error).toBeInstanceOf(SubtitleError);
    return error as SubtitleError;
  }
  throw new Error('Expected function to throw SubtitleError');
}

describe('validateSubtitleSource (SSRF boundary)', () => {
  it('accepts HTTPS archive.org download URLs for SRT and VTT', () => {
    expect(validateSubtitleSource('https://archive.org/download/sintel/sintel.en.srt').hostname).toBe('archive.org');
    expect(validateSubtitleSource('https://archive.org/download/cosmos-laundromat/captions.vtt').pathname).toBe(
      '/download/cosmos-laundromat/captions.vtt',
    );
    expect(validateSubtitleSource('https://archive.org:443/download/a/b.SRT?download=1').search).toBe('?download=1');
  });

  it('rejects non-HTTPS, non-archive hosts, credentials and odd ports', () => {
    expect(rejection(() => validateSubtitleSource('http://archive.org/download/a/b.srt')).message).toMatch(/HTTPS/);
    expect(rejection(() => validateSubtitleSource('https://archive.org.evil.example/download/a/b.srt')).message).toMatch(/approved host/);
    expect(rejection(() => validateSubtitleSource('https://sub.archive.org/download/a/b.srt')).message).toMatch(/approved host/);
    expect(rejection(() => validateSubtitleSource('https://user:pass@archive.org/download/a/b.srt')).message).toMatch(/credentials/);
    expect(rejection(() => validateSubtitleSource('https://archive.org:8443/download/a/b.srt')).message).toMatch(/port/);
  });

  it('rejects non-download paths, traversal and non-subtitle extensions', () => {
    expect(rejection(() => validateSubtitleSource('https://archive.org/metadata/sintel')).message).toMatch(/download/);
    expect(rejection(() => validateSubtitleSource('https://archive.org/details/sintel')).message).toMatch(/download/);
    // URL normalisation resolves this traversal above the root, so it is no longer under /download/.
    expect(rejection(() => validateSubtitleSource('https://archive.org/download/a/../../../../etc/passwd.srt')).message).toMatch(
      /download/,
    );
    // A literal dot-dot sequence anywhere in the path is refused outright.
    expect(rejection(() => validateSubtitleSource('https://archive.org/download/a/..hidden.srt')).message).toMatch(/not allowed/);
    expect(rejection(() => validateSubtitleSource('https://archive.org/download/a/movie.mp4')).message).toMatch(/Only SRT/);
    expect(rejection(() => validateSubtitleSource('https://archive.org/download/a/b.srt.exe')).message).toMatch(/Only SRT/);
  });

  it('rejects malformed URLs', () => {
    expect(rejection(() => validateSubtitleSource('not a url')).message).toMatch(/valid URL/);
    expect(rejection(() => validateSubtitleSource('')).message).toMatch(/valid URL/);
    expect(rejection(() => validateSubtitleSource('/download/a/b.srt')).message).toMatch(/valid URL/);
  });
});

describe('toWebVtt', () => {
  it('converts SRT to WebVTT, preserving cue text and normalising line endings and BOM', () => {
    const srt = '\uFEFF1\r\n00:00:01,000 --> 00:00:03,500\r\n<i>Hello</i> there\r\n\r\n2\r\n00:00:04,250 --> 00:00:06,000\r\nSecond line\r\n';
    const vtt = toWebVtt(srt);
    expect(vtt.startsWith('WEBVTT\n\n')).toBe(true);
    expect(vtt).toContain('00:00:01.000 --> 00:00:03.500');
    expect(vtt).toContain('<i>Hello</i> there');
    expect(vtt).toContain('00:00:04.250 --> 00:00:06.000');
    expect(vtt).not.toContain('\r');
    expect(vtt).not.toContain('\uFEFF');
    expect(vtt.endsWith('\n')).toBe(true);
  });

  it('passes through existing WebVTT and strips script blocks', () => {
    const vtt = 'WEBVTT\n\n00:00:01.000 --> 00:00:02.000\nHi<script>alert(1)</script>';
    const out = toWebVtt(vtt);
    expect(out.startsWith('WEBVTT')).toBe(true);
    expect(out).toContain('Hi');
    expect(out).not.toContain('<script');
    expect(out.endsWith('\n')).toBe(true);
  });

  it('strips script blocks from converted SRT too', () => {
    const out = toWebVtt('1\n00:00:01,000 --> 00:00:02,000\nSafe<script>alert(1)</script>');
    expect(out).toContain('Safe');
    expect(out).not.toContain('script');
  });

  it('rejects empty input, HTML documents, cue-less text and oversized files', () => {
    expect(rejection(() => toWebVtt('')).message).toMatch(/empty/);
    expect(rejection(() => toWebVtt('   \n  ')).message).toMatch(/empty/);
    expect(rejection(() => toWebVtt('<!DOCTYPE html><html><body>Not subtitles</body></html>')).message).toMatch(/did not return a subtitle/);
    expect(rejection(() => toWebVtt('<html>WEBVTT 00:00:01,000 --> 00:00:02,000</html>')).message).toMatch(/did not return a subtitle/);
    expect(rejection(() => toWebVtt('just some plain text, no cues here')).message).toMatch(/no valid SRT cues/);
    const oversized = rejection(() => toWebVtt('a'.repeat(MAX_SUBTITLE_BYTES + 1)));
    expect(oversized.status).toBe(413);
  });

  it('exposes a 400 status by default', () => {
    expect(new SubtitleError('bad').status).toBe(400);
    expect(MAX_SUBTITLE_BYTES).toBe(512 * 1024);
  });
});
