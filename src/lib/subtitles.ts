const MAX_SUBTITLE_BYTES = 512 * 1024;

export class SubtitleError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = 'SubtitleError';
    this.status = status;
  }
}

/**
 * Only Creative Commons subtitle files hosted on the Internet Archive are allowed.
 * The URL is fetched server-side, so this is an SSRF boundary.
 */
export function validateSubtitleSource(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new SubtitleError('Subtitle source must be a valid URL.');
  }
  if (url.protocol !== 'https:') throw new SubtitleError('Subtitle source must use HTTPS.');
  if (url.hostname !== 'archive.org') throw new SubtitleError('Subtitle source is not an approved host.');
  if (url.port && url.port !== '443') throw new SubtitleError('Subtitle source uses an unapproved port.');
  if (url.username || url.password) throw new SubtitleError('Subtitle source may not contain credentials.');
  if (!url.pathname.startsWith('/download/')) throw new SubtitleError('Subtitle source must be an Internet Archive download.');
  if (url.pathname.includes('..')) throw new SubtitleError('Subtitle source path is not allowed.');
  if (!/\.(srt|vtt)$/i.test(url.pathname)) throw new SubtitleError('Only SRT and WebVTT subtitle files are supported.');
  return url;
}

/**
 * Convert an SRT file to WebVTT. Already-valid VTT passes through.
 * Throws SubtitleError if the content does not look like subtitles.
 */
export function toWebVtt(input: string): string {
  if (typeof input !== 'string') throw new SubtitleError('Subtitle file is empty.');
  if (input.length > MAX_SUBTITLE_BYTES) throw new SubtitleError('Subtitle file is too large.', 413);

  let text = input.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim();
  if (!text) throw new SubtitleError('Subtitle file is empty.');

  if (/<(!doctype|html|head|body)\b/i.test(text)) {
    throw new SubtitleError('Subtitle source did not return a subtitle file.');
  }

  if (text.startsWith('WEBVTT')) {
    return `${text.replace(/<script[\s\S]*?<\/script>/gi, '')}\n`;
  }

  if (!/\d{1,2}:\d{2}:\d{2}[,.]\d{1,3}\s*-->\s*\d{1,2}:\d{2}:\d{2}[,.]\d{1,3}/.test(text)) {
    throw new SubtitleError('Subtitle file has no valid SRT cues.');
  }

  text = text.replace(
    /(\d{1,2}:\d{2}:\d{2}),(\d{1,3})(\s*-->\s*)(\d{1,2}:\d{2}:\d{2}),(\d{1,3})/g,
    '$1.$2$3$4.$5',
  );
  text = text.replace(/<script[\s\S]*?<\/script>/gi, '');
  return `WEBVTT\n\n${text}\n`;
}

export function subtitleContentType(): string {
  return 'text/vtt; charset=utf-8';
}

export { MAX_SUBTITLE_BYTES };
