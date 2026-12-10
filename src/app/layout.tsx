import type { Metadata, Viewport } from "next";
import { Fraunces, Sora } from "next/font/google";
import "./globals.css";
import { PlayerProvider } from "@/context/PlayerContext";
import { ThemeProvider } from "@/context/ThemeContext";
import { ServiceWorkerRegister } from "@/components/ServiceWorkerRegister";
import { InstallPrompt } from "@/components/InstallPrompt";
import { SettingsToast } from "@/components/SettingsToast";
import { ReloadSparkle } from "@/components/ReloadSparkle";
import {
  DEFAULT_THEME,
  THEME_IDS,
  THEME_STORAGE_KEY,
} from "@/lib/theme";
import { DATA_MODE_STORAGE_KEY } from "@/lib/dataMode";
import { AUDIO_QUALITY_STORAGE_KEY } from "@/lib/audioQuality";
import { IMAGE_QUALITY_STORAGE_KEY } from "@/lib/imageQuality";
import { HOME_MODE_STORAGE_KEY } from "@/lib/homeMode";

// Shubhu's two voices: Sora carries the interface, Fraunces carries the
// editorial headlines (greeting, shelf titles, page titles). Both are exposed
// as CSS variables so every component reads one type system.
const sora = Sora({
  subsets: ["latin"],
  variable: "--font-sora",
  display: "swap",
});

const fraunces = Fraunces({
  subsets: ["latin"],
  variable: "--font-fraunces",
  display: "swap",
  axes: ["SOFT", "WONK", "opsz"],
});

export const metadata: Metadata = {
  metadataBase: new URL("https://shubhu-version3.vercel.app"),
  title: "Shubhu — Music Web App for Beautiful People",
  description: "Shubhu — Apni library, apna mood, bina ruke. Smooth playback, clean design, aur sab kuch ek jagah.",
  applicationName: "Shubhu",
  alternates: {
    canonical: "https://shubhu-version3.vercel.app",
  },
  icons: {
    icon: [
      { url: "/favicon.ico" },
      { url: "/favicon-32x32.png", sizes: "32x32", type: "image/png" },
    ],
    apple: "/icons/apple-touch-icon.png",
  },

  openGraph: {
    title: "Shubhu — Music Web App for Beautiful People",
    description: "Shubhu — Apni library, apna mood, bina ruke. Smooth playback, clean design, aur sab kuch ek jagah.",
    url: "https://shubhu-version3.vercel.app",
    siteName: "Shubhu",
    locale: "en_US",
    images: [{ url: "/og-image.jpg", width: 1200, height: 630, alt: "Shubhu music web app" }],
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Shubhu — Music Web App for Beautiful People",
    description: "Shubhu — Apni library, apna mood, bina ruke. Smooth playback, clean design, aur sab kuch ek jagah.",
    images: ["/og-image.jpg"],
  },
  // iOS home-screen app: full-screen, opaque status bar so content never
  // slides under the clock/notch.
  appleWebApp: {
    capable: true,
    title: "Shubhu",
    statusBarStyle: "black",
  },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#0b0812",
};

// Applies the saved theme before first paint, then removes the attribute so
// React hydrates the exact server markup. The temporary <style> is filled from
// the theme rules already defined in globals.css, so colours live in one place.
const themeBootstrap = `
(function () {
  var key = ${JSON.stringify(THEME_STORAGE_KEY)};
  var ids = ${JSON.stringify(THEME_IDS)};
  var fallback = ${JSON.stringify(DEFAULT_THEME)};
  var stored = null;
  try { stored = localStorage.getItem(key); } catch (e) {}
  var theme = ids.indexOf(stored) !== -1 ? stored : fallback;
  var token = '[data-theme="' + theme + '"]';

  document.documentElement.setAttribute('data-theme', theme);

  var css = '';
  try {
    for (var i = 0; i < document.styleSheets.length; i++) {
      var sheet = document.styleSheets[i];
      var rules;
      try { rules = sheet.cssRules; } catch (e) { continue; }
      if (!rules) continue;
      for (var j = 0; j < rules.length; j++) {
        var rule = rules[j];
        var selector = rule.selectorText;
        var declarations = rule.style && rule.style.cssText;
        if (!selector || !declarations || selector.indexOf(token) === -1) continue;
        css += selector.split(token).join(':root') + '{' + declarations + '}';
      }
    }
  } catch (e) {}

  if (css) {
    var old = document.getElementById('shubhu-theme-prepaint');
    if (old && old.parentNode) old.parentNode.removeChild(old);
    var style = document.createElement('style');
    style.id = 'shubhu-theme-prepaint';
    style.textContent = css;
    document.head.appendChild(style);
  }

  var removeAttributeBeforeHydration = function () {
    document.documentElement.removeAttribute('data-theme');
  };
  if (typeof queueMicrotask === 'function') {
    queueMicrotask(removeAttributeBeforeHydration);
  } else {
    Promise.resolve().then(removeAttributeBeforeHydration);
  }
})();
`;

// The data-saver preference must be available before React effects run so the
// first search/recommend request and every non-React downloader agree on it.
// This pre-paint script mutates <html> after the server HTML is parsed and
// before React hydrates, so <html> carries suppressHydrationWarning: React
// must keep the DOM value instead of treating the extra attribute as a mismatch.
const dataModeBootstrap = `
(function () {
  var stored = null;
  try { stored = localStorage.getItem(${JSON.stringify(DATA_MODE_STORAGE_KEY)}); } catch (e) {}
  document.documentElement.setAttribute('data-data-mode', stored === 'low' ? 'low' : 'high');
})();
`;

// The audio-quality preference is read by the player and the downloader, so it
// also needs to exist before React effects run.
const audioQualityBootstrap = `
(function () {
  var stored = null;
  try { stored = localStorage.getItem(${JSON.stringify(AUDIO_QUALITY_STORAGE_KEY)}); } catch (e) {}
  document.documentElement.setAttribute(
    'data-audio-quality',
    stored === 'high' ? 'high' : stored === 'low' ? 'low' : 'medium'
  );
})();
`;

// Artwork size is baked into <img src>, so the saved choice must be on <html>
// before React renders; the artwork helpers read this attribute directly.
const imageQualityBootstrap = `
(function () {
  var stored = null;
  try { stored = localStorage.getItem(${JSON.stringify(IMAGE_QUALITY_STORAGE_KEY)}); } catch (e) {}
  document.documentElement.setAttribute(
    'data-image-quality',
    stored === 'data-saver' ? 'data-saver' : stored === 'high' ? 'high' : 'balanced'
  );
})();
`;

// Same pre-paint treatment for the Old / New / Apple phone-Home preference.
const homeModeBootstrap = `
(function () {
  var stored = null;
  try { stored = localStorage.getItem(${JSON.stringify(HOME_MODE_STORAGE_KEY)}); } catch (e) {}
  document.documentElement.setAttribute(
    'data-home-mode',
    stored === 'old' ? 'old' : stored === 'apple' ? 'apple' : 'new'
  );
})();
`;

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`dark h-full bg-[var(--background)] text-[var(--foreground)] antialiased ${sora.variable} ${fraunces.variable}`}
    >
      <head>
        {/* YouTube thumbnails are requested as soon as the first card paints;
            warm the connection once so they do not open TLS on demand. */}
        <link rel="preconnect" href="https://i.ytimg.com" crossOrigin="anonymous" />
        <link rel="dns-prefetch" href="https://i.ytimg.com" />
        <script dangerouslySetInnerHTML={{ __html: themeBootstrap }} />
        <script dangerouslySetInnerHTML={{ __html: dataModeBootstrap }} />
        <script dangerouslySetInnerHTML={{ __html: audioQualityBootstrap }} />
        <script dangerouslySetInnerHTML={{ __html: imageQualityBootstrap }} />
        <script dangerouslySetInnerHTML={{ __html: homeModeBootstrap }} />
      </head>
      <body className="h-full overflow-hidden bg-[var(--background)] text-[var(--foreground)] font-sans">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              "@context": "https://schema.org",
              "@type": "WebSite",
              name: "Shubhu",
              url: "https://shubhu-version3.vercel.app",
            }),
          }}
        />
        <ThemeProvider>
          <ReloadSparkle />
          <PlayerProvider>{children}</PlayerProvider>
          <ServiceWorkerRegister />
          <InstallPrompt />
          <SettingsToast />
        </ThemeProvider>
      </body>
    </html>
  );
}
