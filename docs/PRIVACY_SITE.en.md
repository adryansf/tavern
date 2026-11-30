# Tavern Website Privacy Notice

**Version:** 1.1 · **Updated:** November 30, 2026

This is a translation of the [Portuguese notice](PRIVACY_SITE.md); if they differ, the Portuguese version prevails.

This notice explains how the Tavern website (tavern.adryanfreitas.dev) handles data. The desktop app has its own notice: the [app privacy notice](PRIVACY.md) (in Portuguese).

In short: the website uses no cookies, statistics stay **off** until you click **Allow**, and the website works the same if you don't allow them.

## Controller and contact

The data controller is **Adryan Freitas**, an individual, contact: [contato@adryanfreitas.dev](mailto:contato@adryanfreitas.dev).

As a small-scale processing agent, the controller is exempt from appointing a data protection officer (Brazilian ANPD Resolution CD/ANPD No. 2/2022, art. 11). The address above is the channel for data subjects and for the ANPD.

## Audience

The website is open to everyone, but the Tavern app is meant for **adults 18 and over**. People under 18 should not allow the statistics described below.

## What the website handles

### 1. Page access (hosting)

The website is hosted on **GitHub Pages**, by **GitHub, Inc.** As with any website, when you open a page your browser connects to GitHub's servers, which log the IP address and technical connection data (such as the browser and the page requested) to deliver the site and protect it from abuse. GitHub does this as the host, on every visit, regardless of your choice about statistics. GitHub's handling of this data follows the [GitHub General Privacy Statement](https://docs.github.com/site-policy/privacy-policies/github-general-privacy-statement).

The website does not load fonts, scripts, images or videos from other services: everything comes from the site itself.

### 2. Optional statistics (PostHog)

Statistics are **off by default**. On your first visit, the website shows a notice with two equally prominent buttons: **Not now** and **Allow**. Only after **Allow** does the website download PostHog's code and start sending events; before that, PostHog's code is not even downloaded and nothing is sent. Closing the notice without choosing counts as **Not now** on this page; the notice returns on the next page until you choose.

If you allow it, only these events are sent, with these properties:

| Event | When | Properties |
| --- | --- | --- |
| `$pageview` | when a page opens | `lang` (page language) |
| `$pageleave` | when you leave the page (close, reload or go to another address) | time spent on the page and how far it was scrolled (in pixels and as a percentage) |
| `download_clicked` | when you click an installer | `os`, `arch`, `format`, `version`, `detected` (whether the system was detected automatically) |
| `discord_clicked` | when you click a Discord link | `location` (part of the page: header, page hero, games, community, footer) |
| `github_clicked` | when you click a GitHub link | `location` |
| `support_clicked` | when you click a support link | `platform` (`kofi`, `livepix_unico` or `livepix_mensal`) |
| `language_switched` | when you change the language | `to` (chosen language) |

With each event, the PostHog SDK sends technical metadata: the page address (URL, host and path) and, when a page is opened, its title; the page you came from (referrer); the UTM parameters of the link that brought you to the site; the browser's user agent (which gives the browser, operating system and device type); the browser language; and the screen and window size. It also sends random identifiers (visitor, session, window and page view) created when statistics start, after **Allow**; they exist only while the page is open, are not stored, and disappear when you close or reload the page. If the same open page records a new page view (navigation without reloading), the event also carries the previous page view's path, the time spent on it and how far it was scrolled. The browser's time zone is not sent.

What does **not** happen:

- no identifier is kept between visits: PostHog leaves nothing stored in your browser (data stays only in the memory of the open page), so each visit is independent;
- no person profiles, no session recording and no automatic capture of clicks or text (autocapture);
- the IP address is discarded by the PostHog project and IP geolocation is off, so there is no country or city.

If your browser sends the **Global Privacy Control** signal, the website treats it as a refusal: the notice does not appear and nothing is sent.

## Purposes and legal basis

Statistics help us understand where visits come from, whether pages are read (time and scrolling) and which downloads and links people care about, to improve the website and Tavern. The legal basis is **consent** (Brazil's LGPD, art. 7, I), given by clicking **Allow**.

You can withdraw consent at any time, as easily as you gave it: use the **Privacy preferences** link in the footer of any page and choose **Not now**. From then on, nothing else is sent. An event that was already sent may still be processed by the provider until the end of the retention period.

The website asks again 12 months after your choice, or if this notice changes what is collected.

## Recipients and international transfer

Statistics are received by **PostHog, Inc.**, as processor, in a project hosted in the **United States**, so data is transferred outside Brazil. The transfer is based on your specific and highlighted consent (LGPD, art. 33, VIII) and is also covered by PostHog's data processing agreement (DPA). See also [PostHog's privacy policy](https://posthog.com/privacy).

## Retention

- **Statistics (PostHog):** up to **1 year** from the event, then deleted by the provider.
- **In your browser:** your choice is kept until you clear the site's data (see the table below).

## Cookies and local storage

The website **uses no cookies**. It keeps only two items in your browser's local storage (`localStorage`), which are never sent to anyone:

| Item | Purpose | Duration |
| --- | --- | --- |
| `tavern-site:consent` | remember your statistics choice (choice, date and version of this notice); also serves as a local record of the choice | until you clear the site's data; the choice is valid for 12 months, then the site asks again |
| `tavern-site:lang-banner` | remember that you closed the "View in English?" bar | until you clear the site's data |

Both are needed for the website to remember what you decided. If your browser blocks local storage, the website keeps working and simply asks again.

## External links

Links to Discord, GitHub, Ko-fi and LivePix are plain links: the website sends no data to these services. When you open them, you are using services with their own privacy policies.

## Rights and requests

To exercise your rights under the LGPD (art. 18) — such as confirmation, access, correction, anonymization, deletion or information about sharing — write to [contato@adryanfreitas.dev](mailto:contato@adryanfreitas.dev). Because statistics are anonymous and keep no identifier between visits, it is generally not possible to find the events of a specific person; your request will be answered all the same. To stop sending data, just use **Privacy preferences** in the footer.

## Changes to this notice

Changes are published on this page, with a new version and date at the top. If a change affects what is collected, the website asks for your choice again.
