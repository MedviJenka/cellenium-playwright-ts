# Confirmed defects – SauceDemo

Every defect was reproduced manually with a Playwright script and is covered by an automated regression test that
asserts the **correct** behaviour (the behaviour of `standard_user`). These tests fail while the defect exists.
Run them with `npm run test:regression`; each failing test carries an `issue` annotation pointing here.

Environment: https://www.saucedemo.com, Chromium 1.66 build, Windows 11, 2026-12-28.

## problem_user

### BUG-001 – Every inventory product shows the same placeholder image
- **Preconditions:** logged in as `problem_user`.
- **Steps:** open `/inventory.html`.
- **Expected:** each card shows its own product photo (as for `standard_user`, e.g. `sauce-backpack-1200x1500-*.jpg`).
- **Actual:** all six cards show `/assets/sl-404-*.jpg`, a photo of a dog.
- **Severity:** High – customers cannot see what they buy.
- **Evidence:** `docs/evidence/problem-user-inventory.png` vs `docs/evidence/standard-user-inventory.png`;
  `regression/problemUser.spec.ts` (DOM, compared with standard_user) and `regression/problemUser.bini.spec.ts`
  (bini judges the photo against the title, no reference needed).

### BUG-002 – "Add to cart" does nothing for three products
- **Preconditions:** `problem_user`, empty cart.
- **Steps:** on the inventory page click **Add to cart** for Sauce Labs Bolt T-Shirt, Sauce Labs Fleece Jacket, or Test.allTheThings() T-Shirt (Red).
- **Expected:** the button turns into **Remove** and the cart badge shows 1.
- **Actual:** nothing changes; `localStorage['cart-contents']` is not updated. Backpack, Bike Light and Onesie work.
- **Severity:** Critical – half of the catalog cannot be bought.
- **Evidence:** `regression/problemUser.spec.ts` › `"<product>" can be added to the cart` (3 fail, 3 pass).

### BUG-003 – "Remove" on the inventory page does nothing
- **Preconditions:** `problem_user`, Sauce Labs Backpack added from the inventory page (badge 1).
- **Steps:** click **Remove** on the Backpack card.
- **Expected:** badge disappears, button returns to **Add to cart**.
- **Actual:** badge stays at 1, button stays **Remove**.
- **Severity:** Medium – items can still be removed from the cart page.
- **Evidence:** `regression/problemUser.spec.ts` › `removing a product on the inventory page empties the cart`.

### BUG-004 – Sorting does not reorder products
- **Preconditions:** `problem_user`.
- **Steps:** choose **Price (low to high)**.
- **Expected:** prices ascending: 7.99, 9.99, 15.99, 15.99, 29.99, 49.99.
- **Actual:** order unchanged (29.99, 9.99, 15.99, 49.99, 7.99, 15.99); the dropdown label stays "Name (A to Z)".
- **Severity:** Medium.
- **Evidence:** `regression/problemUser.spec.ts` › `sorting by price low to high orders the products`.

### BUG-005 – Last Name input writes into First Name
- **Preconditions:** `problem_user`, one item in the cart, on `/checkout-step-one.html`.
- **Steps:** type `Ada` in First Name, `Lovelace` in Last Name, `10115` in Zip.
- **Expected:** each field keeps its value; **Continue** opens the overview.
- **Actual:** First Name shows the last characters typed into Last Name, Last Name stays empty, and **Continue** shows `Error: Last Name is required`. Checkout is impossible.
- **Severity:** Critical – blocks every purchase.
- **Evidence:** `regression/problemUser.spec.ts` › `checkout information fields keep their values`.

### BUG-006 – Product titles open the wrong details page
- **Preconditions:** `problem_user`.
- **Steps:** click a product title on the inventory page.
- **Expected:** the details page of that product.
- **Actual:** the page of the product with the next id: Backpack → Fleece Jacket, Bike Light → Bolt T-Shirt, Bolt T-Shirt → Onesie, Onesie → Test.allTheThings() T-Shirt, T-Shirt (Red) → Backpack, Fleece Jacket → "ITEM NOT FOUND".
- **Severity:** High.
- **Evidence:** `regression/problemUser.spec.ts` › `every product title opens its own details page` (fails on all 6 products).

## visual_user

Found by exploration on 2026-12-28 (WEB-001 to WEB-008, `docs/evidence/web/exploration-log.json`), Chromium at 1280 px
and 390 px, each confirmed in 2 of 2 runs. The `standard_user-*.png` files next to each screenshot show the correct state.

### BUG-007 – Sauce Labs Backpack shows a dog photo
- **Preconditions:** logged in as `visual_user`.
- **Steps:** open `/inventory.html`.
- **Expected:** the Backpack card shows `sauce-backpack-1200x1500-*.jpg`, as for `standard_user`.
- **Actual:** the card shows `/assets/sl-404-*.jpg` (a dog). The other five cards are correct.
- **Reproducibility:** always – 5 of 5 loads, unlike the prices (BUG-008), which change on every load.
- **Scope:** only `visual_user`. `standard_user`, `performance_glitch_user` and `error_user` never show the dog
  (0 of 5 loads on every card). `problem_user` shows it on all six cards, which is the separate BUG-001.
- **Severity:** High.
- **Evidence:** `docs/evidence/web/visual_user-inventory-1280.png`; `regression/visualUser.spec.ts` ›
  `every product shows the same image as for standard_user` (fails on the Backpack) and `regression/visualUser.bini.spec.ts`
  (title check and reference comparison: Backpack fails, the other five pass). The passing control
  `inventory/productImages.spec.ts` proves the unaffected users show no placeholder.

### BUG-008 – Inventory prices differ from the checkout prices
- **Preconditions:** `visual_user`, empty cart.
- **Steps:** add Backpack, Fleece Jacket and Bike Light on the inventory page; go through the cart to the overview.
- **Expected:** each overview price and the Item total match the prices shown on the inventory cards.
- **Actual:** the inventory shows new random prices on each load (e.g. $64.8, $44.99, $89.98 = $199.77); the cart,
  the details page and the overview use the catalog prices ($29.99, $49.99, $9.99; Item total $89.97).
- **Severity:** Critical – the customer pays a different amount than shown.
- **Evidence:** `docs/evidence/web/visual_user-inventory-3-added.png`, `docs/evidence/web/visual_user-overview.png`;
  `regression/visualUser.spec.ts` › `checkout charges the prices shown on the inventory page`.

### BUG-009 – Product name contains code syntax (all users)
- **Steps:** open the inventory as any user.
- **Actual:** the name "Test.allTheThings() T-Shirt (Red)" and the description "carry.allTheThings()" read as code.
  The text is the same for `standard_user`, so it is catalog copy, not a `visual_user` defect.
- **Severity:** Low (content). No automated test: it would fail forever on intended demo copy.
- **Evidence:** `docs/evidence/web/visual_user-card-red-tshirt.png`, `docs/evidence/web/standard_user-card-red-tshirt.png`.

### BUG-010 – Some prices do not have two decimals
- **Preconditions:** `visual_user`.
- **Steps:** open or reload the inventory several times.
- **Expected:** every price has the form `$0.00`.
- **Actual:** about 1 in 9 prices loses a digit: `$30`, `$15.7`, `$48.3`, `$1.2` (7 of 60 prices in 10 reloads).
- **Severity:** Medium.
- **Evidence:** `docs/evidence/web/visual_user-inventory-1280.png`; `regression/visualUser.spec.ts` ›
  `every inventory price has two decimals`. Because `parsePriceToCents()` stays strict, other `visual_user` tests
  that read prices may also fail with `No price in the form $0.00`.

### BUG-011 – "Price (low to high)" does not order the shown prices
- **Preconditions:** `visual_user`.
- **Steps:** choose **Price (low to high)**.
- **Expected:** the displayed prices ascend.
- **Actual:** the sort uses the hidden catalog prices, so the shown prices are out of order
  (e.g. $67.87, $59.67, $17.81, $61.99, $97.42, $46.03).
- **Severity:** Medium.
- **Evidence:** `regression/visualUser.spec.ts` › `sorting by price low to high orders the shown prices`.

### BUG-012 – Cart icon is moved onto the sort box
- **Preconditions:** `visual_user`.
- **Steps:** open the inventory at 1280 px (or 390 px).
- **Expected:** the cart icon at the top right (x 1220, y 10 at 1280 px), as for `standard_user`.
- **Actual:** x 1034, y 39, on top of the sort dropdown; at 390 px it sits in the middle of the header.
- **Severity:** Medium.
- **Evidence:** `docs/evidence/web/visual_user-header.png`; `regression/visualUser.spec.ts` ›
  `the cart icon is at the same place as for standard_user`.

### BUG-013 – "Add to cart" button of the Red T-Shirt sticks out of its card
- **Preconditions:** `visual_user`, viewport 1280 px.
- **Steps:** look at the Test.allTheThings() T-Shirt (Red) card.
- **Expected:** the button lies inside the card (right edge 1135, card edge 1170).
- **Actual:** the button's right edge is at 1189, 19 px outside the card, and is cut off.
- **Severity:** Low.
- **Evidence:** `docs/evidence/web/visual_user-card-red-tshirt.png`; `regression/visualUser.spec.ts` ›
  `every product keeps its button inside its card` (fails on the Red T-Shirt).

### BUG-014 – Two product names are right-aligned
- **Preconditions:** `visual_user`.
- **Steps:** open the inventory.
- **Expected:** names use `text-align: start`, as for `standard_user`.
- **Actual:** Sauce Labs Bolt T-Shirt and Sauce Labs Fleece Jacket use `text-align: right`.
- **Severity:** Low.
- **Evidence:** `docs/evidence/web/visual_user-inventory-1280.png`; `regression/visualUser.spec.ts` ›
  `every product name is aligned as for standard_user` (fails on 2 products).

## Security (all users)

### SEC-001 – Session can be forged without a password
- **Preconditions:** none (fresh browser).
- **Steps:** set cookie `session-username=standard_user` for `www.saucedemo.com`, open `/inventory.html`.
- **Expected:** redirect to login.
- **Actual:** the inventory opens as `standard_user`. The session is only a client-side cookie holding the username. (A forged `locked_out_user` cookie *is* refused.)
- **Severity:** High (authentication bypass). Accepted by design for a demo site; a real shop must use a server-issued, unguessable session token.
- **Evidence:** `regression/sessionSecurity.spec.ts` › `a hand-made session cookie does not grant access`.

### SEC-002 – Session cookie is neither HttpOnly nor Secure
- **Steps:** log in, inspect cookies.
- **Expected:** `HttpOnly` and `Secure` set.
- **Actual:** both false; any script on the page (XSS) can read the session and it may travel over plain HTTP.
- **Severity:** Medium.
- **Evidence:** `regression/sessionSecurity.spec.ts` › `the session cookie is HttpOnly and Secure`.

### SEC-003 – No protection against framing (clickjacking)
- **Steps:** `GET https://www.saucedemo.com/` and read the response headers.
- **Expected:** `X-Frame-Options: DENY|SAMEORIGIN` or CSP `frame-ancestors`.
- **Actual:** neither header is sent (the site is served by GitHub Pages).
- **Severity:** Low.
- **Evidence:** `regression/sessionSecurity.spec.ts` › `pages refuse to be framed by other origins`.

## Hosting (all users)

### BUG-015 – Deep links answer HTTP 404
- **Steps:** `GET https://www.saucedemo.com/inventory.html` (or any inner page) without a browser.
- **Expected:** HTTP 200.
- **Actual:** `/` answers 200; every inner page answers 404, and the app renders through the GitHub Pages 404
  fallback. Monitors and crawlers see a broken site.
- **Severity:** Low.
- **Evidence:** `regression/deepLinks.spec.ts` › `every inner page answers 200` (fails on all 6 routes).
