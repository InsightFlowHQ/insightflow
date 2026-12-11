# The website, and using your own domain

https://insightflowhq.github.io/ is a few pages and the installers. InsightFlow itself runs on each person's computer, so the website needs no server: GitHub Pages hosts it for free.

It has its own repository, [insightflowhq.github.io](https://github.com/InsightFlowHQ/insightflowhq.github.io), because that name gives it that address. Once a day, its workflow builds the pages from `public/` here and publishes them. To publish a change straight away, open **Actions > Publish** there and press **Run workflow**.

To look at it first: `npm run site`, then open the `_site` folder with any local web server.

## Your own domain

1. In `package.json` here, set `site` to the new address, like `https://yourdomain.com`, and change the install commands in `README.md`. Installed copies answer **Test connection** only from the address they were installed with, so people who already have InsightFlow run the install command once more.
2. Where you bought the domain, add these DNS records:

   | Type | Name | Value |
   |---|---|---|
   | A | `@` | `185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153` (four records) |
   | CNAME | `www` | `insightflowhq.github.io` |

   For a subdomain such as `insightflow.yourdomain.com`, one CNAME record named `insightflow` to `insightflowhq.github.io` is enough. On Cloudflare, choose **DNS only**.
3. In the website repository, **Settings > Secrets and variables > Actions > Variables**: add `SITE_DOMAIN` with your domain (no `https://`).
4. Then **Settings > Pages > Custom domain**: type the domain. When GitHub says the DNS check passed, tick **Enforce HTTPS**.
5. Run the workflow once.
