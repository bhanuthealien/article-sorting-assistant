# Article Sorting Assistant — RMS Jhansi Division

A conventional database-driven web application. No AI, LLM, OpenAI API, or external AI service is used.

## Included
- Responsive public search interface.
- PostgreSQL-backed search across locality, Delivery PO, division and PIN.
- Case-insensitive partial matching and source traceability.
- Administrator login, record listing, manual record creation/edit/delete API, CSV/Excel import preview/commit and import history.
- PDF text extraction for review only. PDF content is never auto-assigned to a Delivery PO; convert/verify records into the standard CSV/Excel columns before committing.
- Initial CSV containing 547 records from Jalaun, Jhansi and Lalitpur sorting lists.

## Database fields
`division`, `serial_no`, `locality`, `pin_code`, `delivery_po`, `source_file`, `source_page`.
The field `delivery_po` represents the post office printed in the supplied sorting list. Do not reinterpret or infer it.

## Run locally
1. Install Node.js 20+ and PostgreSQL.
2. Create an empty PostgreSQL database.
3. Copy `.env.example` to `.env`; set `DATABASE_URL`, a long random `SESSION_SECRET`, `ADMIN_USERNAME`, and a strong `ADMIN_PASSWORD`.
4. Run `npm install` then `npm start`.
5. Open `http://localhost:3000`.

The app creates its database tables on startup. To seed the initial database, use the included `data/seed-sorting-data.csv` in the administrator import screen. Review the preview and confirm import.

## Cloud deployment
Deploy as a Node web service on a cloud host (for example Render) and attach a managed PostgreSQL database. Set the environment variables from `.env.example` in the host dashboard. Use persistent managed PostgreSQL; do not use a local SQLite/file database for production. Enable HTTPS. Set `NODE_ENV=production` and rotate the session secret/password before launch.

## Important deployment/security notes
- This package is deployment-ready source, not a deployed live website. A cloud host account, database and administrator credentials are required to publish a public URL.
- Configure a strong unique administrator password and session secret. Do not commit `.env` to source control.
- Restrict administrator access to designated personnel and maintain backups of the database and original sorting-list files.
- CSV/Excel import expects columns matching the included seed file headers. Review every import before commit. PDF parsing is text extraction only and requires human structuring/verification before import.
- The initial dataset should be reconciled against current signed/approved official sorting lists before operational use. The database is only as accurate as the supplied source documents.
