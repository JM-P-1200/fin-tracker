# Easy Google Sheets synchronization

No Google Cloud project, service account, API key, or OAuth configuration is required.

## 1. Create the Google Sheet

Create or open the spreadsheet you want Steward Financing to synchronize with. Copy its ID from:

`https://docs.google.com/spreadsheets/d/SPREADSHEET_ID/edit`

## 2. Add the supplied script

1. In the spreadsheet, select **Extensions → Apps Script**.
2. Delete the example code in the editor.
3. Open [`google-apps-script/Code.gs`](google-apps-script/Code.gs) from this repository and copy its complete contents into the Apps Script editor.
4. Replace `REPLACE_WITH_A_LONG_RANDOM_SECRET` with a private phrase of at least 32 characters.
5. Save the script.

## 3. Deploy the script

1. Select **Deploy → New deployment**.
2. Select **Web app**.
3. Set **Execute as** to **Me**.
4. Set **Who has access** to **Anyone**.
5. Select **Deploy**, approve Google's permission prompt, and copy the `/exec` web-app URL.

## 4. Configure Vercel

Add these environment variables to the Vercel project:

- `GOOGLE_APPS_SCRIPT_URL` — the `/exec` deployment URL.
- `GOOGLE_APPS_SCRIPT_SECRET` — exactly the same private phrase used in `Code.gs`.

Redeploy the application after adding the variables.

## 5. Connect Steward Financing

1. Open **Finance Settings → Google Sheets synchronization**.
2. Paste the spreadsheet ID.
3. Use **Push to Sheet** once. The script creates and formats all managed tabs.

## Sync rules

- **Push to Sheet** replaces the managed tabs with current app data.
- **Pull from Sheet** updates matching database IDs and inserts rows with blank IDs.
- Pull never deletes app records.
- Keep database IDs unchanged when editing existing rows.
- Archive members in Steward Financing instead of deleting spreadsheet rows.
- Make a backup before large spreadsheet edits.
