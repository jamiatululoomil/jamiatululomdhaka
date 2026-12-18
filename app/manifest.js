export default function manifest() {
  return {
    name: 'Jamiatul Uloomil Islamia Dhaka',
    short_name: 'JIUD',
    description: 'Website for Jamiatul Uloomil Islamia Dhaka',
    start_url: '/login',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#ffffff',
    theme_color: '#008B45',
    icons: [
      {
        src: '/logo.svg',
        sizes: 'any',
        type: 'image/svg+xml',
        purpose: 'any maskable',
      },
    ],
  };
}
