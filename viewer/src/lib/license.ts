// Offline Ed25519 license verifier. Release builds must replace this development public key.
const PUBLIC_KEY_B64 = 'REPLACE_WITH_ED25519_PUBLIC_KEY_BASE64';
export const LICENSE_CONFIGURED = !PUBLIC_KEY_B64.startsWith('REPLACE_');
export type License = { payload: { product: 'hubshot'; email?: string; issued_at: string; expires_at?: string; license_id: string }; signature: string };
export async function verifyLicense(raw: string): Promise<boolean> {
  if (!LICENSE_CONFIGURED) return false;
  try {
    const license = JSON.parse(raw) as License;
    const keyBytes = Uint8Array.from(atob(PUBLIC_KEY_B64), c => c.charCodeAt(0));
    const sig = Uint8Array.from(atob(license.signature), c => c.charCodeAt(0));
    const key = await crypto.subtle.importKey('raw', keyBytes, { name: 'Ed25519' }, false, ['verify']);
    const payload = new TextEncoder().encode(JSON.stringify(license.payload));
    if (license.payload.product !== 'hubshot' || !license.payload.license_id) return false;
    if (license.payload.expires_at && Date.parse(license.payload.expires_at) < Date.now()) return false;
    return crypto.subtle.verify({ name: 'Ed25519' }, key, sig, payload);
  } catch { return false; }
}

