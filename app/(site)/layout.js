import { SiteProvider, SiteHeader, SiteFooter, SiteNotice } from "@/components/site";

export default function SiteLayout({ children }) {
  return (
    <SiteProvider>
      <SiteHeader />
      <SiteNotice />
      <main>{children}</main>
      <SiteFooter />
    </SiteProvider>
  );
}
