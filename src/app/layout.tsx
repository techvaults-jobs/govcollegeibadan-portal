import type { Metadata, Viewport } from "next"
import { Montserrat, Roboto, Roboto_Condensed } from "next/font/google"
import { Providers } from "@/components/layout/providers"
import { NetworkBanner } from "@/components/layout/network-banner"
import { ServiceWorker } from "@/components/layout/pwa"
import "./globals.css"

// The three families governmentcollegeibadan.com uses, self-hosted by Next.
const roboto = Roboto({ subsets: ["latin"], weight: ["400", "500", "700"], variable: "--font-roboto", display: "swap" })
const condensed = Roboto_Condensed({
  subsets: ["latin"],
  weight: ["400", "600", "700"],
  variable: "--font-roboto-condensed",
  display: "swap",
})
const montserrat = Montserrat({ subsets: ["latin"], weight: ["500", "700"], variable: "--font-montserrat", display: "swap" })

export const metadata: Metadata = {
  title: { default: "GCI Portal · Government College Ibadan", template: "%s · GCI Portal" },
  description: "The Government College Ibadan school portal: fees, results, hostel, school store and buttery cards.",
  applicationName: "GCI Portal",
  icons: {
    icon: [
      { url: "/icons/favicon-48.png", sizes: "48x48" },
      { url: "/icons/icon-192.png", sizes: "192x192" },
    ],
    apple: "/icons/apple-touch-icon.png",
  },
  appleWebApp: { capable: true, title: "GCI Portal", statusBarStyle: "default" },
  formatDetection: { telephone: false },
  robots: { index: false, follow: false },
}

export const viewport: Viewport = {
  themeColor: "#002F67",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-NG" className={`${roboto.variable} ${condensed.variable} ${montserrat.variable}`}>
      <body>
        <NetworkBanner />
        <ServiceWorker />
        <Providers>{children}</Providers>
      </body>
    </html>
  )
}
