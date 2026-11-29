import { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Autonomous Bot & Archival Control Terminal // Internet Graveyard',
  description: 'Internal autonomous pipeline, scraper telemetry, and database moderation console.',
  robots: {
    index: false,
    follow: false,
    noarchive: true,
    nosnippet: true
  }
};

export default function BotLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
