// Steward Financing — Google Sheets bridge
// 1. Replace the value below with a long private phrase.
// 2. In Google Sheets: Extensions -> Apps Script, paste this entire file.
// 3. Deploy -> New deployment -> Web app -> Execute as Me -> Anyone.
// 4. Put the same secret and the deployment URL in Vercel.
const STEWARD_SYNC_SECRET = 'REPLACE_WITH_A_LONG_RANDOM_SECRET';

function doPost(event) {
  try {
    const request = JSON.parse(event.postData.contents || '{}');
    if (!request.secret || request.secret !== STEWARD_SYNC_SECRET) {
      return jsonResponse({ ok: false, error: 'Unauthorized sync request.' });
    }
    const spreadsheet = SpreadsheetApp.openById(request.spreadsheetId);
    if (request.action === 'write') return writeSheets(spreadsheet, request.datasets || []);
    if (request.action === 'read') return readSheets(spreadsheet, request.sheets || []);
    return jsonResponse({ ok: false, error: 'Unknown sync action.' });
  } catch (error) {
    return jsonResponse({ ok: false, error: error.message || String(error) });
  }
}

function writeSheets(spreadsheet, datasets) {
  let updatedRows = 0;
  datasets.forEach(function (dataset) {
    let sheet = spreadsheet.getSheetByName(dataset.title);
    if (!sheet) sheet = spreadsheet.insertSheet(dataset.title);
    sheet.clearContents();
    const values = [dataset.columns].concat(dataset.rows || []);
    if (values.length && dataset.columns.length) {
      sheet.getRange(1, 1, values.length, dataset.columns.length).setValues(values);
      sheet.setFrozenRows(1);
      sheet.getRange(1, 1, 1, dataset.columns.length).setFontWeight('bold').setBackground('#dbeafe');
      sheet.autoResizeColumns(1, dataset.columns.length);
    }
    updatedRows += Math.max(0, values.length - 1);
  });
  return jsonResponse({ ok: true, updatedRows: updatedRows });
}

function readSheets(spreadsheet, requestedSheets) {
  const datasets = requestedSheets.map(function (definition) {
    const sheet = spreadsheet.getSheetByName(definition.title);
    if (!sheet || sheet.getLastRow() === 0) return { title: definition.title, values: [] };
    return { title: definition.title, values: sheet.getDataRange().getValues() };
  });
  return jsonResponse({ ok: true, datasets: datasets });
}

function doGet() {
  return jsonResponse({ ok: true, service: 'Steward Financing Google Sheets bridge' });
}

function jsonResponse(value) {
  return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);
}
