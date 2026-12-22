# RUNSA Sports — Supabase setup

## 1. Create the database
Create a Supabase project. Open SQL Editor, paste all of `setup.sql`, and run it once on a fresh project. For a project where the original setup is already installed, run `director-portal-migration.sql` once after updating the site.

## 2. Configure the website
The supplied values are also recorded in the root `.env` file for tooling that reads dotenv files. This is a static site with no build step, so the browser does **not** load `.env`; keep the public values in `js/config.js` for the site to use. `.env` is excluded from Git. These browser-side values are public: never put a `service_role` or other secret key in either file.
Enable Email authentication in Authentication → Providers. Configure your site URL and redirect URLs in Authentication → URL Configuration for your deployed domain. Email confirmation is recommended.

## 3. Create the main administrator
In Supabase → Authentication → Users, add your own user with an email and password (confirm the email if needed). Then run this in SQL Editor, replacing the email:
```sql
update public.profiles set role='admin', approval_status='approved'
where id=(select id from auth.users where email='YOUR_ADMIN_EMAIL');
```
Sign in at `admin.html` with that email and password. The role is assigned in the database, not from public registration.

## 4. Sport directors
Directors register at `admin.html` using name, department, email and password. They confirm email if enabled, then wait for an administrator to approve their registration before portal access is granted. Approved directors can submit news, fixtures, match results, track and field events/results, and pictures. Fixture and track-event submissions require a date, start time and venue; the same slot cannot be reserved twice across either event type, including while a submission is pending. Pending submissions can be edited or deleted by their author; after approval, directors can update scores for their own fixtures/results and time/distance marks for their track results. Picture submissions include a sport selector, and fixture submissions can include separate home and away team pictures. Administrators approve director accounts in the Sport director registrations panel and review/reject content submissions in Pending submissions.

On the first administrator sign-in after these changes, the current homepage executive team and star athletes are imported into Admin → Executive Team and Admin → Star Athletes. From then on, those lists control the public homepage; administrators can add, edit or delete entries there.

## 5. EmailJS
Create an EmailJS service and email template. Set the public key, service ID and template ID in `js/config.js`. Configure the template recipient to your own email, and use `{{name}}`, `{{email}}`, `{{subject}}`, `{{message}}` in the template. Set Reply-To to `{{email}}`. Restrict allowed origins in EmailJS and enable appropriate abuse protection. The contact form uses EmailJS, not FormSubmit.

## 6. Run and deploy
Serve the folder over HTTP (for local testing: `python -m http.server 8000`), then open http://localhost:8000. Deploy the project root as a static site on Vercel (Framework Preset: Other; no build command required). Internet access is needed for the Supabase and EmailJS SDKs.
Existing static pictures and pages are retained. Images uploaded through the existing admin are compressed and stored as data URLs in the content table; for large galleries, migrate to Supabase Storage. Test registration, approval, public visibility and contact delivery before launch.

## 7. Images and intro
The homepage intro plays on each page load (and is skipped for reduced-motion users).
In Admin → Gallery, select multiple files for a new entry; the same category and caption apply to each. Directors can select Picture in the portal, choose its sport category, and submit multiple files; each becomes a separate pending submission. Gallery categories include Football, Basketball, Athletics, Volleyball, Chess, Scrabble, Badminton, Table Tennis and Tennis. Fixture submissions can include separate home and away team pictures. News submissions accept one primary image per item.
Images are decoded in the browser, resized to at most 1600 pixels on the longest edge, and encoded as WebP before saving. JPG, PNG and WebP are widely supported; other formats such as HEIC, TIFF and animated images depend on browser decoding and may fail or become a still frame. Unsupported files show an error. Image data is stored in the existing content table; large batches consume database space. If a batch fails partway through, check saved items before retrying to avoid duplicates. External image URLs are not converted; upload a file for WebP conversion.
