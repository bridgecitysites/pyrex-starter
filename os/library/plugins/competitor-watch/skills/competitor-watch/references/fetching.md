# Fetching store data

Which tool can reach a store depends on where the session runs. Use the same method for a store every week: different methods can see different currencies or stock.

## Which tool, where

| Where the session runs | What works | Notes |
|---|---|---|
| A shell with open internet (some computers and environments) | `watch.py fetch` | Complete for Shopify stores, fast, and keeps page text out of the conversation |
| A cloud session (the shell is refused: "403" or "Tunnel connection failed") | Exa's fetch tool (`web_fetch_exa`), WebFetch | Exa returns JSON and web pages as raw text; it refuses XML and JavaScript files (`CRAWL_UNEXPECTED_CONTENT_TYPE`) |
| A session linked to the owner's computer | The built-in browser | Sees the store as a visitor in the owner's country, so prices may be in CAD |

## Shopify stores

To tell if a store runs on Shopify: `<store>/products.json` returns JSON, or its pages load files from `cdn.shopify.com`.

| URL | What it gives | Size |
|---|---|---|
| `<product URL>.json` | `product.variants[]` with `price` and `compare_at_price` (text, store currency) and the product's `created_at` | 3–10 KB a product |
| `<product URL>.oembed` | `offers[]` with `price` (a number), `currency_code` and `in_stock`; no sale price | 1–2 KB |
| `<product URL>.js` | variants with `price` and `compare_at_price` in cents, and `available` | Exa refuses it; fine from a shell or browser |
| `<store>/products.json?limit=250&page=N` | the whole catalog, 250 products a page, `available` per variant | large: shell only (`fetch` uses it) |
| `<store>/meta.json` | the store's `currency` and `published_products_count` | small |

With Exa, fetch `<product URL>.json` with `maxCharacters` around 10000 so the variants aren't cut off, and `<product URL>.oembed` for stock and currency. Exa can fetch several URLs in one call. For each product:

- `price_min` and `price_max`: the lowest and highest variant `price`
- `compare_at_max`: the highest `compare_at_price` among variants where it's above that variant's `price`, else `null`
- `variants`: how many there are; `in_stock`: offers with `in_stock: true`
- the store's `currency`: `currency_code` from `.oembed`

WebFetch summarises pages with a small model and won't hand back raw JSON. Ask it for exactly the fields: "For every variant give the title, price, compare_at_price and availability as a table."

## Other platforms

- **Any product page:** most stores embed schema.org Product data with `offers.price`, `priceCurrency` and `availability`. Ask WebFetch for the price, currency, regular price if it's on sale, and whether it's in stock.
- **WooCommerce:** many stores answer `<store>/wp-json/wc/store/v1/products?per_page=100` publicly. Prices are in cents (`prices.price`, `prices.regular_price`, `prices.currency_code`).
- **Marketplaces (Amazon, Etsy, eBay):** their terms limit automated access. Check by hand.

## With the browser

Open the store's home page first, then read the JSON from within the page with JavaScript (the same site, so no cross-site request), keeping only the fields above. Don't sign in, add to cart or accept anything; decline cookie banners where possible.
