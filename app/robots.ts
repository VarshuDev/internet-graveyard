import { MetadataRoute } from 'next';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: [
          '/bot',
          '/api/bot',
          '/admin',
          '/api/admin',
          '/api/cron',
          '/api/scraper'
        ]
      }
    ]
  };
}
