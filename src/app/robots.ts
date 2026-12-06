import type { MetadataRoute } from 'next';

function getBaseUrl(): string {
  const raw =
    process.env.NEXT_PUBLIC_SITE_URL ||
    process.env.URL ||
    process.env.DEPLOY_PRIME_URL ||
    process.env.NEXT_PUBLIC_APP_URL ||
    'http://localhost:3000';
  return raw.replace(/\/+$/, '');
}

export default function robots(): MetadataRoute.Robots {
  const baseUrl = getBaseUrl();
  return {
    rules: [
      {
        userAgent: '*',
        allow: [
          '/',
          '/ads.txt',
          '/category',
          '/game',
          '/search',
          '/developer',
          '/developer/docs',
          '/docs',
          '/terms',
          '/privacy',
          '/developer/terms',
          '/developer/privacy',
          '/developer/agreement',
          '/creator-agreement',
        ],
        disallow: ['/admin', '/admin/', '/api/', '/sandbox/', '/play-test/', '/design-system'],
      },
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}
