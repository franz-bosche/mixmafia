// Genera la coppia di chiavi che firma le licenze.
// - privata (PEM): va SOLO nella variabile LICENSE_PRIVATE_KEY del server
// - pubblica (JWK): viene incorporata nell'app (dj-app/license-public.json)
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
const pem = privateKey.export({ type: 'pkcs8', format: 'pem' });
const jwk = publicKey.export({ format: 'jwk' });
const outDir = process.argv[2] || 'keys';
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'license-private.pem'), pem, { mode: 0o600 });
fs.writeFileSync(path.join(outDir, 'license-public.json'), JSON.stringify({ kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y }, null, 2));
console.log('Creati', path.join(outDir, 'license-private.pem'), 'e', path.join(outDir, 'license-public.json'));
console.log('Valore per LICENSE_PRIVATE_KEY (una riga):');
console.log(JSON.stringify(pem));
