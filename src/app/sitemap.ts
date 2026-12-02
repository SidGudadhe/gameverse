import type { MetadataRoute } from 'next';
import { gvDb } from '@/lib/database';

export const dynamic = 'force-dynamic';

function getBaseUrl(): string {
  const raw =
    process.env.NEXT_PUBLIC_SITE_URL ||
    process.env.URL ||
    process.env.DEPLOY_PRIME_URL ||
    process.env.NEXT_PUBLIC_APP_URL ||
    'http://localhost:3000';
  return raw.replace(/\/+$/, '');
}

export default function sitemap(): MetadataRoute.Sitemap {
  const baseUrl = getBaseUrl();
  const now = new Date();

  const staticRoutes: MetadataRoute.Sitemap = [
    { url: `${baseUrl}/`, lastModified: now, changeFrequency: 'daily', priority: 1.0 },
    { url: `${baseUrl}/developer`, lastModified: now, changeFrequency: 'weekly', priority: 0.9 },
    { url: `${baseUrl}/developer/docs`, lastModified: now, changeFrequency: 'weekly', priority: 0.8 },
    { url: `${baseUrl}/category`, lastModified: now, changeFrequency: 'daily', priority: 0.8 },
    { url: `${baseUrl}/search`, lastModified: now, changeFrequency: 'daily', priority: 0.7 },
    { url: `${baseUrl}/terms`, lastModified: now, changeFrequency: 'monthly', priority: 0.3 },
    { url: `${baseUrl}/privacy`, lastModified: now, changeFrequency: 'monthly', priority: 0.3 },
    { url: `${baseUrl}/developer/terms`, lastModified: now, changeFrequency: 'monthly', priority: 0.3 },
    { url: `${baseUrl}/developer/privacy`, lastModified: now, changeFrequency: 'monthly', priority: 0.3 },
    { url: `${baseUrl}/developer/agreement`, lastModified: now, changeFrequency: 'monthly', priority: 0.3 },
  ];

  const categoryRoutes: MetadataRoute.Sitemap = gvDb.getCategories().map((cat) => ({
    url: `${baseUrl}/category/${cat.slug}`,
    lastModified: now,
    changeFrequency: 'daily',
    priority: 0.7,
  }));

  const gameRoutes: MetadataRoute.Sitemap = gvDb
    .getGames({ status: 'PUBLISHED' })
    .map((game) => ({
      url: `${baseUrl}/game/${game.slug}`,
      lastModified: game.publishedAt ? new Date(game.publishedAt) : now,
      changeFrequency: 'weekly',
      priority: 0.8,
    }));

  // Strictly public Player + Developer routes only; never expose /admin* URLs.
  return [...staticRoutes, ...categoryRoutes, ...gameRoutes];
}
