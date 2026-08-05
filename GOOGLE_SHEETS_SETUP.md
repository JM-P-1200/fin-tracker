# Google Sheets synchronization

Steward Financing uses a server-side Google service account. The private key is never shipped to the browser.

1. In Google Cloud, enable the Google Sheets API and create a service account.
2. Create a JSON key for that service account.
3. Add these production environment variables in Vercel:
   - `GOOGLE_SERVICE_ACCOUNT_EMAIL`
   - `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY` (keep the `\n` line breaks)
4. Create a Google spreadsheet and share it as **Editor** with the service-account email.
5. Copy the spreadsheet ID from `https://docs.google.com/spreadsheets/d/SPREADSHEET_ID/edit`.
6. In Steward Financing, open **Finance Settings → Google Sheets synchronization**, paste the ID, then use **Push to Sheet** once to create/populate the managed tabs.

## Sync rules

- **Push to Sheet** replaces the managed tabs with the current app data.
- **Pull from Sheet** updates rows with matching database IDs and inserts rows whose ID is blank.
- Pull never deletes app rows. Archive a person in the app instead of deleting their spreadsheet row.
- Keep IDs unchanged when editing existing rows.
- Pull projects, people, and receipts before their dependent transactions; the connector already processes tabs in a safe order.
- Make a backup before large spreadsheet edits.

The integration intentionally uses explicit push/pull controls. This makes conflicts visible and prevents a spreadsheet edit from silently overwriting newer app data.
