// Writes vec.json: a fresh ML-KEM-1024 key, and the ciphertext and shared secret
// the browser library (@noble/post-quantum) produces for opening value 0x09 x 32.
// tests/interop.rs then checks that the Rust crate produces the same bytes.
import { writeFileSync } from 'node:fs';
import { ml_kem1024 } from '@noble/post-quantum/ml-kem.js';

const k = ml_kem1024.keygen();
const m = new Uint8Array(32).fill(9);
const e = ml_kem1024.encapsulate(k.publicKey, m);
const hex = (b) => Buffer.from(b).toString('hex');
writeFileSync(new URL('./vec.json', import.meta.url), JSON.stringify({ ek: hex(k.publicKey), ct: hex(e.cipherText), ss: hex(e.sharedSecret) }));
console.log('vec.json written: ek', k.publicKey.length, 'B, ct', e.cipherText.length, 'B');
