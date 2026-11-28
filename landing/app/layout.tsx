import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import '@fontsource-variable/geist';
import './globals.css';

export const metadata: Metadata = {
  title: 'AptiPrep | Crack every aptitude test',
  description: 'Practice quantitative aptitude, logical reasoning, verbal ability, and data interpretation. Try four questions before you sign in.',
  icons: { icon: '/favicon.svg' },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
