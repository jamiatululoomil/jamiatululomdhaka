import "./globals.css";
import { AuthProvider } from "@/components/auth";

export const metadata = {
  title: "জামিয়াতুল উলূমিল ইসলামিয়া",
  description: "মাদরাসার পরিচিতি, ভর্তি, নোটিশ ও পরীক্ষার ফলাফল",
};

export default function RootLayout({ children }) {
  return (
    <html lang="bn">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Amiri:wght@400;700&family=Anek+Bangla:wght@600;800&family=Hind+Siliguri:wght@400;500;600;700&family=Noto+Serif+Bengali:wght@500;700&display=swap"
        />
      </head>
      <body>
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
