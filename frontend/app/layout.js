import './globals.css';
export const metadata = {
  title: 'Rozana Quran',
  description: 'Rozana Quran parhein — daily goal, streak, 30 din ki history, bookmark aur Urdu tarjuma.',
  manifest: '/manifest.json',
  icons: { apple: '/icon-192.png' },
};
export const viewport = { themeColor: '#0f5c4c' };
export default function Layout({ children }) {
  return (<html lang="ur-Latn"><head>
    <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Amiri+Quran&family=Noto+Nastaliq+Urdu&display=swap" />
  </head><body><main>{children}</main></body></html>);
}
