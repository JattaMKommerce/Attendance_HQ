const path = require('path');

/**
 * Where uploaded files live. On a host that replaces the app folder on every deploy (git deploy),
 * set UPLOADS_DIR and STORAGE_DIR to folders outside it so photos, documents and selfies survive.
 *   UPLOADS_DIR  public uploads served at /uploads (photos, documents, social posts)
 *   STORAGE_DIR  private files never served directly (attendance selfies)
 */
const UPLOADS_DIR = path.resolve(process.env.UPLOADS_DIR || path.join(__dirname, '../../uploads'));
const STORAGE_DIR = path.resolve(process.env.STORAGE_DIR || path.join(__dirname, '../../storage'));

/** '/uploads/documents/x.pdf' -> absolute path inside UPLOADS_DIR, or null if it points anywhere else. */
function uploadPathFromUrl(fileUrl) {
  const rel = String(fileUrl || '').replace(/\\/g, '/').replace(/^\/+/, '').replace(/^api\//, '');
  if (!rel.startsWith('uploads/')) return null;
  const full = path.resolve(UPLOADS_DIR, rel.slice('uploads/'.length));
  return full.startsWith(UPLOADS_DIR + path.sep) ? full : null;
}

module.exports = { UPLOADS_DIR, STORAGE_DIR, uploadPathFromUrl };
