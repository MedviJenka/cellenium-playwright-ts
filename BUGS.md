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
- **Evidence:** `regression/problemUser.spec.ts` › `"<product>" title opens its own details page` (6 fail).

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
