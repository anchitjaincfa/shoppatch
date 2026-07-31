import type { Metadata, Viewport } from 'next';
import { Inter, JetBrains_Mono } from 'next/font/google';
import { ToastProvider } from '@/components/ui/Toast';
import { NO_FLASH_THEME_SCRIPT } from '@/components/shell/theme';
import './globals.css';

const inter = Inter({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-inter',
});

const mono = JetBrains_Mono({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-mono-stack',
});

const POSITIONING =
  'ShopPatch turns repeated customer-chat failures into approved, tested, reversible knowledge updates.';

export const metadata: Metadata = {
  title: {
    default: 'ShopPatch',
    template: '%s · ShopPatch',
  },
  description: POSITIONING,
  applicationName: 'ShopPatch',
  keywords: [
    'ecommerce chatbot',
    'knowledge base',
    'regression testing',
    'merchant policy',
    'deterministic',
    'rollback',
  ],
  authors: [{ name: 'ShopPatch' }],
  openGraph: {
    type: 'website',
    siteName: 'ShopPatch',
    title: 'ShopPatch — anyone can ship a chatbot. ShopPatch teaches it to sell.',
    description: POSITIONING,
    locale: 'en_US',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'ShopPatch — anyone can ship a chatbot. ShopPatch teaches it to sell.',
    description: POSITIONING,
  },
  robots: { index: true, follow: true },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#fbfbfa' },
    { media: '(prefers-color-scheme: dark)', color: '#0c0d10' },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning className={`${inter.variable} ${mono.variable}`}>
      <head>
        {/* Applies a stored theme choice before first paint — no flash of the wrong palette. */}
        <script dangerouslySetInnerHTML={{ __html: NO_FLASH_THEME_SCRIPT }} />
      </head>
      <body className="min-h-dvh bg-canvas font-sans text-ink antialiased">
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
