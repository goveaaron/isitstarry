# Google Search Setup for isitstarry.com (2-Minute Guide)

Your site already has all technical SEO in place: clean title & description, canonical links, structured data (`WebSite`, `WebApplication`, `SoftwareApplication`), `sitemap.xml`, `robots.txt`, square 48px/96px/192px favicons, and clean `/extension.html` + `/privacy.html` subpages for Google sitelinks.

Follow these 3 quick steps in Google Search Console so Google indexes `isitstarry.com` in **1–2 days** instead of waiting weeks.

---

## Step 1: Verify `isitstarry.com` in Google Search Console

1. Open [Google Search Console](https://search.google.com/search-console) and sign in with your Google account.
2. Click **Add property** (top-left dropdown).
3. Choose the **Domain** box (left side), type `isitstarry.com`, and click **Continue**.
4. Google will show a **TXT record** that looks like `google-site-verification=abc123...`. Click **Copy**.
5. Open your **Spaceship** dashboard → **Domain Manager** → click `isitstarry.com` → **Advanced DNS** → **Add record**:
   - **Type:** `TXT`
   - **Host:** `@`
   - **Value:** paste the `google-site-verification=...` string
   - **TTL:** leave default (or `30 min`)
6. Save the DNS record, wait ~1–2 minutes, then go back to Google Search Console and click **Verify**.

---

## Step 2: Submit your sitemap

1. In Google Search Console (with `isitstarry.com` selected), click **Sitemaps** in the left sidebar.
2. In the **Add a new sitemap** box, enter:
   ```text
   https://isitstarry.com/sitemap.xml
   ```
3. Click **Submit**. It should show **Success** with 3 discovered URLs (`/`, `/extension.html`, `/privacy.html`).

---

## Step 3: Request Indexing for faster appearance

1. Click the **URL Inspection** search bar at the very top of Google Search Console.
2. Paste `https://isitstarry.com/` and press **Enter**.
3. Click **Request Indexing** (takes ~30 seconds).
4. Repeat once for `https://isitstarry.com/extension.html`.

That's it! Google usually crawls and indexes requested pages within 24–48 hours, and shows your square icon and sitelinks automatically as it builds trust in the new domain.
