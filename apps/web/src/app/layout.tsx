import type { Metadata } from 'next';
import './globals.css';
import { Providers } from '@/components/Providers';

export const metadata: Metadata = {
  title: 'InsureCore | Enterprise Insurance Policy, Underwriting & Claims Platform',
  description:
    'Modern enterprise insurance SaaS platform for quoting, underwriting, policy issuance, claims assessment, and financial settlements.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="font-sans antialiased min-h-screen">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
