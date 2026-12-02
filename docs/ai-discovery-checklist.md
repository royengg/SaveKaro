# SaveKaro AI discovery checklist

The first Gemini audit found SaveKaro in **0 of 24 unbranded answers** and **0 of 30 repeat answers**. The first milestone is a recurring, accurate recommendation or citation on questions SaveKaro already serves well. Track branded accuracy separately. Get the priority pages into Google Search, then see whether Gemini starts using them. Indexing is an eligibility requirement for links in Google AI Overviews and AI Mode. Gemini Apps is a separate surface with its own answer and source behavior. [Google Search guidance](https://developers.google.com/search/docs/appearance/ai-features) · [Gemini Apps sources](https://support.google.com/gemini/answer/14143489)

## 1. Make each priority question answerable

| Gemini questions | Action | Evidence to check |
| --- | --- | --- |
| **p06, p09, p20** · Where to find fashion deals, follow Myntra sales, or browse Amazon India and Myntra for free | Publish the public Myntra feed and link it from Home and the fashion guide. Make Amazon India and Myntra access easy to see when signed out. | Recent dates in IST, direct merchant links, listed prices when available, and clear retailer checkout instructions. Keep both feeds stocked with usable deals. |
| **p11, p19** · DesiDime alternatives and free multi-store deal browsing | Publish the SaveKaro and DesiDime comparison. Explain sourcing, voting, comments, store coverage, alert behavior, and guest browsing. | Each claim can be tested by browsing the public feeds or following an official source link. |
| **p02, p05, p18** · Free alerts and target-price alerts | Explain product-link and keyword matching, optional maximum price, and in-app and optional email delivery. Include a worked example and link to alert setup. | Demonstrate a matching incoming deal and a below-limit price. Track this group as a fit for deal alerts. |
| **p21, p23, p24** · Real Amazon discounts, coupon vs cashback, and whether a shared deal is available | Add a dated deal example and checkout math to the existing guides. | Include the exact product variant and posted price, how to check the seller, stock and delivery, and what is payable today or after cashback. Label any illustrative prices. |

## 2. Fix what can block crawling and repeat visits

- [ ] Deploy the frontend and backend together. Check the priority pages while signed out. Confirm they return HTTP 200, serve main content in the HTML, and have a single canonical URL. Confirm `/sitemap.xml` and both child sitemaps return XML and the new URLs appear in `/sitemap-pages.xml`.
- [ ] In Search Console, filter the Page indexing report to the submitted sitemap. Use URL Inspection on Home, the Myntra page, the comparison, and the revised guides. Test the live URL and request indexing for priority pages after deployment. Check the indexed status and Google-selected canonical after Google revisits. [URL Inspection](https://support.google.com/webmasters/answer/9012289/)
- [ ] Open five reported soft 404 examples from the current sitemap. Return 404 or 410 for missing listings, redirect when there is a true equivalent, and keep useful active pages on 200 with real content. Check five *Crawled – currently not indexed* examples for thin, repetitive or dead deal content. Compare the two canonical conflicts against their intended URLs. Validate a Search Console issue after fixing the underlying examples. [Page indexing report](https://support.google.com/webmasters/answer/7440203)
- [ ] Spot-check five public offers each week for product or sale match, date, current availability, and title accuracy. Fix the source when the link goes to the wrong product. Expire confirmed ended deals promptly. Leave the price unspecified when the listing lacks a reliable figure.

## 3. Earn coverage readers can check independently

- [ ] Collect a small sample of current offers, links to the published feature explanations, and one screen recording that demonstrates a real product-link alert match. Include any conditions on the sample offers and the recording date.
- [ ] Ask relevant shopping editors and reviewers to try SaveKaro and tell you what they found. Start with Myntra coverage and practical shopping guides. Track articles or videos that actually publish, the public URL, the date, and which claims they verify. [Xeropen’s Myntra guide](https://xeropen.in/myntra-shopping-guide) · [Retales’ Myntra sale guide](https://retales.in/knowledge/articles/myntra-end-of-reason-sale-december-2026-eors-dates) · [Paisa Vasool Deals’ price guide](https://www.paisavasooldeals.com/articles/price-tracker-flipkart-amazon-india/)

## 4. Close the remaining gaps where the product fits

| Gemini questions | What would move them forward |
| --- | --- |
| **p01, p03, p04** · Best India deal sites, fashion and beauty, Amazon and Flipkart deals | Build a consistent supply of fresh offers for each audience. Use public store or category pages once enough qualifying listings are regularly available. Seek independent shopping coverage that tests several platforms. |
| **p07, p08** · Headphones under ₹2,000 and laptops under ₹50,000 | Publish budget collections when they can maintain enough recent, correctly priced offers. Check the exact model, condition, variant, and total cost. |
| **p12** · FreeKaaMaal alternatives | Use a dated, sourced comparison after testing both services and checking the differences in offers, coupons, and rewards. |
| **p10, p13, p16, p22** · Continuous Amazon monitoring, Buyhatke replacements, and Myntra or Nykaa price history | These questions generally need retailer monitoring or historical price data. Revisit them if SaveKaro adds those features or can cite reliable historical data for an exact product. Keep the incoming-deal alert promise precise. |
| **p14, p17** · Replacement Myntra coupons and coupon provider comparisons | Address these with tested coupon codes, eligibility rules, and clear verification dates if SaveKaro starts maintaining that inventory. |
| **p15** · DesiDime or FreeKaaMaal | Treat this as a competitor-only question. A recommendation for either named provider is a valid answer. |

## 5. Repeat the audit and use the results

- [ ] Replay the same 24 discovery questions in fresh Gemini conversations two to four weeks after the priority pages are indexed. Keep the exact question wording, India audience, language, and sign-in conditions consistent with the baseline. Record the run date, engine, answers, and visible source URLs. Treat the interval as a checkpoint, since recrawl and answer uptake can vary.
- [ ] Score three columns separately for each prompt. Record whether the answer mentions SaveKaro, recommends it, and cites a SaveKaro URL. Repeat the same ten buying prompts three times each. Count a promising result as recurring when at least two independent runs of a question give an accurate recommendation or citation. Keep the five branded accuracy questions in a separate score.
- [ ] If the pages are indexed and Gemini leaves SaveKaro out, compare the sources it uses for the missing prompts. Improve offer freshness, product evidence, and independent coverage where those sources expose a concrete gap. If SaveKaro appears with the wrong feature claims, fix the public explanation and repeat the branded check.
