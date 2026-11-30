import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "katex/dist/katex.min.css";
import "./globals.css";
import { SystemRibbon } from "@/components/SystemRibbon";
import { frontendBrandStyle, getFrontendContent } from "@/lib/frontend-content";
import { getSystemRibbon } from "@/lib/system-ribbon";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export async function generateMetadata(): Promise<Metadata> {
  const content = await getFrontendContent();
  const name = [content.site.productName, content.site.productSuffix].filter(Boolean).join(" ");
  return {
    title: {
      default: content.site.seoTitle,
      template: `%s · ${name}`,
    },
    description: content.site.seoDescription,
    keywords: content.site.seoKeywords,
  };
}

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const [systemRibbon, content] = await Promise.all([getSystemRibbon(), getFrontendContent()]);
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
      style={frontendBrandStyle(content)}
    >
      <body className="flex min-h-full flex-col">
        <SystemRibbon ribbon={systemRibbon} />
        {children}
      </body>
    </html>
  );
}
