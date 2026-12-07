import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "CHS Driver",
  description: "CHS delivery, collection and end-of-day report for drivers.",
  applicationName: "CHS Driver",
  appleWebApp: { capable: true, title: "CHS Driver", statusBarStyle: "default" },
  icons: {
    icon: [
      { url: "/logo.svg", type: "image/svg+xml" },
      { url: "/icons/favicon-32.png", sizes: "32x32", type: "image/png" },
    ],
    apple: "/icons/apple-touch-icon.png",
  },
};

export const viewport: Viewport = {
  themeColor: "#b3261e",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

// Catch the browser's "install app" offer before React loads; InstallCard picks it up.
const installScript = `window.addEventListener('beforeinstallprompt',function(e){e.preventDefault();window.__installEvt=e;});`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="zh" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: installScript }} />
      </head>
      <body className="flex min-h-full flex-col bg-stone-100 text-stone-900">{children}</body>
    </html>
  );
}
