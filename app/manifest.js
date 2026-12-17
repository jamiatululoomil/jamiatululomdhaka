export default function manifest() {
  return {
    name: 'Jamiatul Ulumil Islamia Dhaka',
    short_name: 'Jamiatul Ulum',
    description: 'Academic Administration & Result Portal - Jamiatul Ulumil Islamia Dhaka',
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
