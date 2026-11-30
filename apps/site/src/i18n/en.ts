import type { Dict } from './pt'

export const en: Dict = {
  meta: {
    title: 'Tavern — browser and idle games in one place',
    description:
      'Desktop hub for your browser and idle games: up to 4 accounts side by side with isolated logins, any game by URL and Discord alerts. Free.',
    ogAlt: 'Tavern, a desktop hub for browser and idle games',
  },
  nav: {
    features: 'Features',
    games: 'Games',
    download: 'Download',
    community: 'Community',
    support: 'Support',
    languageLabel: 'Language',
    languagePt: 'Português',
    languageEn: 'English',
    menu: 'Menu',
    openMenu: 'Open menu',
    closeMenu: 'Close menu',
    github: 'Tavern on GitHub',
    discord: 'Tavern Discord',
  },
  zoom: {
    open: 'Enlarge image',
    close: 'Close enlarged image',
  },
  langBanner: {
    // Shown on the English page: offers the Portuguese version.
    text: 'Ver em português?',
    action: 'Ver em português',
    dismiss: 'Close',
  },
  hero: {
    title: 'Your browser and idle games in one place',
    subtitle: 'Up to 4 accounts side by side, each with its own login. Free and open source.',
    version: 'Version {version}',
    github: 'View on GitHub',
    screenshotAlt: 'Tavern accounts panel with four accounts open',
    demoNote: 'Screenshots from demo mode, with fictional accounts and data.',
  },
  features: {
    title: 'Built for playing on several accounts',
    accounts: {
      title: 'Multiple accounts, side by side',
      body: 'Up to 4 accounts of the same game, each with its own isolated profile and login, in a 2×2 grid, columns, rows or focus view. Zoom, sound and a detachable window per account.',
      imageAlt: 'Tavern browser with four accounts side by side',
    },
    otherGames: {
      title: 'Any game by its address',
      body: 'Paste the address of a browser game. It joins the game picker with the site’s icon and gets the same panel of up to 4 accounts, each with its own session.',
    },
    notifications: {
      title: 'Alerts on Discord and Telegram',
      body: 'Notices for rare catches, purchases, connection drops and a daily report, on Discord and Telegram.',
    },
  },
  games: {
    title: 'Games with automation',
    intro:
      'In some games Tavern also takes care of the repetitive tasks. Automation is optional: it always starts turned off and only acts after you enable it on each account.',
    automates: 'What gets automated',
    more: {
      title: 'Which game comes next?',
      body: 'The list grows with the community. Request a game and vote in the polls on Discord.',
      cta: 'Request a game on Discord',
    },
  },
  privacy: {
    title: 'Privacy and security',
    vault: {
      title: 'Encrypted vault',
      body: 'A master password protects tokens, webhook and Telegram bot in an encrypted vault.',
    },
    local: {
      title: 'Your data stays with you',
      body: 'Accounts, inventories and settings never leave your computer.',
    },
    telemetry: {
      title: 'Telemetry off until you allow it',
      body: 'Usage statistics and error reports are only sent if you click Allow. No game data is sent.',
    },
    appPrivacyLink: 'App privacy notice',
  },
  download: {
    title: 'Download Tavern',
    subtitle: 'Free, for Windows, macOS and Linux.',
    tabs: { windows: 'Windows', macos: 'macOS', linux: 'Linux' },
    requirements: {
      title: 'Requirements',
      windows: 'Windows 10 or later (x64 and ARM64)',
      macos: 'macOS 12 or later (Apple Silicon and Intel)',
      linux: 'Linux (x64 and ARM64)',
    },
    labels: {
      appleSilicon: 'Apple Silicon',
      intel: 'Intel',
      universal: 'Universal',
      x64: 'x64',
      arm64: 'ARM64',
      installer: 'Installer',
      dmg: 'Disk image (.dmg)',
      zip: 'Compressed archive (.zip)',
      appImage: 'AppImage',
      deb: '.deb package',
      tarGz: '.tar.gz archive',
      exe: 'Installer (.exe)',
    },
    downloadFor: 'Download for {os}',
    download: 'Download',
    seeDownloads: 'See downloads',
    otherOptions: 'Other systems and formats',
    intelMac: 'Intel Mac? Download here',
    size: 'Size: {size}',
    unavailable: 'This file is not available in this release.',
    tabEmpty: 'No files for this system in this release.',
    fallback: 'See all releases on GitHub',
    mobileNote: 'Tavern is a desktop app. Open this page on Windows, macOS or Linux to download it.',
    warning: {
      windowsTitle: 'Did Windows warn you?',
      windowsBody:
        'Until the installers are signed, Windows shows a warning (SmartScreen) the first time you open it.',
      windowsSteps: 'Click More info → Run anyway.',
      macosTitle: 'Did macOS warn you?',
      macosBody:
        'Until the installers are signed, macOS shows a warning (Gatekeeper) the first time you open it.',
      macosSteps:
        'Open it from Finder with Control + click → Open, or allow it in System Settings → Privacy & Security.',
    },
  },
  community: {
    title: 'Community',
    discord: {
      title: 'Discord',
      body: 'Game requests, polls, help, and chats in Portuguese and English.',
      cta: 'Join Discord',
    },
    github: {
      title: 'GitHub',
      body: 'Code, bugs and releases. Tavern is free software.',
      cta: 'View on GitHub',
    },
  },
  support: {
    title: 'Support the project',
    intro: 'Tavern is and will stay free, with no paid plan or locked features. If you want to help, support it with whatever amount you like.',
    kofi: { title: 'Ko-fi', body: 'Card or PayPal.', cta: 'Support on Ko-fi' },
    livepix: {
      title: 'LivePix',
      body: 'Payment via Pix (Brazil).',
      single: 'One-time support',
      monthly: 'Monthly support',
    },
    perksTitle: 'What you get',
    perks: [
      '💚 Supporter role (one-time) or 💜 Monthly Supporter role (monthly) on Discord',
      'Supporter-only channel and voice chat',
      '💚 tag on your game requests',
    ],
    connectDiscord: 'Connect Discord on the platform to receive the role.',
  },
  consent: {
    title: 'Anonymous statistics',
    body: 'If you allow it, we measure visits, time on pages and clicks anonymously, using PostHog (USA), for up to 1 year. The site uses no cookies and works the same if you decline.',
    privacyLink: 'Site privacy notice',
    decline: 'Not now',
    accept: 'Allow',
    close: 'Close',
  },
  footer: {
    license: 'GPL-3.0-or-later license',
    privacy: 'Privacy',
    terms: 'Terms',
    preferences: 'Privacy preferences',
    github: 'GitHub',
    discord: 'Discord',
    disclaimer:
      'Tavern is an independent project. It is not affiliated with, sponsored by or endorsed by PokéIdle, Nintendo, The Pokémon Company, Game Freak or the developers of other compatible games. Names, trademarks, images and data from those games belong to their owners.',
  },
  legal: {
    privacyTitle: 'Site privacy',
    privacyAppTitle: 'App privacy',
    termsTitle: 'Terms of use',
    privacyDescription:
      'How the Tavern website handles data: anonymous statistics only with your permission, no cookies, and what stays in your browser.',
    privacyAppDescription:
      'Privacy notice of the Tavern app (in Portuguese): what stays on your computer, update checks and optional data collection.',
    termsDescription: 'Terms of use of Tavern (in Portuguese), a free and open source (GPL-3.0-or-later) desktop app for adults 18+.',
    notTranslated: 'The official document is available in Portuguese only.',
    backHome: 'Back to home',
  },
  notFound: {
    title: 'Page not found',
    body: 'The address you opened does not exist or has moved.',
    home: 'Back to home',
  },
}
