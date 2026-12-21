import type { MetadataRoute } from 'next';

/**
 * AI crawlers repeatedly walk every catalogue id, forcing a cold render per
 * page and inflating Vercel Fast Origin Transfer. Search engines stay allowed.
 */
const AI_CRAWLERS = [
  'ClaudeBot',
  'Claude-Web',
  'anthropic-ai',
  'GPTBot',
  'ChatGPT-User',
  'OAI-SearchBot',
  'CCBot',
  'Bytespider',
  'Amazonbot',
  'Applebot-Extended',
  'Google-Extended',
  'PerplexityBot',
  'meta-externalagent',
  'FacebookBot',
  'cohere-ai',
  'Diffbot',
  'ImagesiftBot',
  'YouBot',
  'PanguBot',
];

const DISALLOWED_AI = AI_CRAWLERS.map((userAgent) => ({ userAgent, disallow: '/' }));

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      ...DISALLOWED_AI,
      {
        userAgent: '*',
        allow: '/',
        disallow: ['/api/', '/auth/', '/login', '/reset-password', '/profile', '/watchlist', '/sb/'],
      },
    ],
  };
}
