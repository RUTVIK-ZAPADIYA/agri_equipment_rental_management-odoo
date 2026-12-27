# Public website and login page

The website lives in `client/src/modules/landing`. Signed-out visitors see it at `/`; every other address shows `/login`'s page and keeps the address, so signing in continues to the requested screen. Signed-in users go to their workspace as before. **Farmer login** opens the separate [farmer portal](portals.md#farmer-portal) at `/farmer`.

## The tractor run

`harvest/run.js` is the only clock. One GSAP timeline (13.6 s) moves plain numbers: tractor position, mower position and camera state. It never reads the scroll position. ScrollTrigger only pauses it off screen and fades the text.

| Renderer           | Used for                                                              |
| ------------------ | --------------------------------------------------------------------- |
| `HarvestScene.jsx` | React Three Fiber field: desktop, and a lighter version for tablets   |
| `HarvestFlat.jsx`  | Layered images: phones, data saver, no WebGL, slow software rendering |
| Flat, static       | Visitors who prefer reduced motion                                    |

Crops, ground and stubble share one shader function that compares each plant's world position with the mower position, so the cut always follows the tractor. Wheel rotation is distance divided by wheel radius. Progress survives a visit to `/login`, but not a page reload.

## Data

`GET /api/v1/public/catalog` needs no sign-in. It returns active services and rates, fleet counts by category, village names and four totals. It must never return farmers, bookings, registration numbers, costs or equipment locations; `server/tests/public.test.js` guards this.

- Rates and new services come from **Rental services** in the ERP.
- Availability is the number of machines whose status is Available now. It is not a promise for a date.
- Live totals appear once all four are above zero. Until then the page shows the initial business figures, labelled as approximate.
- Villages appear on the map at their own latitude and longitude if set, otherwise grouped at the district centre when the district is listed in `coverage.js`. Unlisted districts appear in the list view.
- The map loads tiles from OpenStreetMap, which receives visitors' IP addresses. For heavy traffic, use a commercial tile provider and update the `img-src` policy in `server/src/app.js`.

## Replacing content

| Content               | Where                                                                               |
| --------------------- | ----------------------------------------------------------------------------------- |
| Photographs           | `client/public/agri/`, same file names                                              |
| Side-view tractor     | `mower.webp`; update the pixel measurements in `HarvestScene.jsx` and `harvest.css` |
| Phone, email, address | `VITE_BUSINESS_*` in `client/.env.local`; blank values are hidden                   |
| Testimonials          | `testimonials` in `catalog.js`, with the customer's permission                      |
| Initial figures       | `initialStats` in `catalog.js`                                                      |

The contact and rental forms post to `/api/v1/public/requests`. Every request becomes an inquiry for the office. If the phone number belongs to one registered farmer with an email address, that address also receives a private link, valid for 48 hours, to choose the time; the confirmed request then joins the [automatic queue](automation.md). The website shows the same answer in both cases, so it does not reveal who is a customer. Requests are limited per address and per phone number. Opening an email or copying the text remains possible.
