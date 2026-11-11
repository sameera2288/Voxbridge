# IDEAHUB

IDEAHUB is a frontend-only student ideas demo built with HTML, CSS, and vanilla JavaScript. Demo accounts, ideas, likes, comments, and notifications are held in browser memory; they reset when the page is reloaded and are not shared across browsers.

## Run locally

Requires Node.js and npm. No Python, Flask, MySQL, or backend service is used.

```sh
npm install
npm run dev
```

Open the local URL printed by Vite. Build and preview the static site with:

```sh
npm run build
npm run preview
```

Run the frontend tests with `npm test`.

## Demo logins

| Role | Email | Password |
| --- | --- | --- |
| Student | `student@gmail.com` | `student123` |
| Admin | `admin@gmail.com` | `admin123` |

These are public, client-side demo credentials, not secure authentication. Student registration creates an in-memory demo account. Admin-only screens are available only after choosing Admin Login and using the admin demo account.
