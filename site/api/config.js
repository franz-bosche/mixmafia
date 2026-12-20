// GET /api/config — valori pubblici per le pagine del sito (nessun segreto).
import { json, preflight } from './_lib/core.js';
export const OPTIONS = preflight;
export function GET() {
  return json({
    supabaseUrl: process.env.SUPABASE_URL || '',
    supabaseAnonKey: process.env.SUPABASE_ANON_KEY || '',
    downloadWin: process.env.DOWNLOAD_WIN_URL || '',
    downloadMac: process.env.DOWNLOAD_MAC_URL || '',
  });
}
