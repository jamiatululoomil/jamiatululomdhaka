/** @type {import('next').NextConfig} */
const nextConfig = {
  serverExternalPackages: ['firebase-admin', '@google-cloud/firestore', 'jwks-rsa', 'jose'],
};

export default nextConfig;