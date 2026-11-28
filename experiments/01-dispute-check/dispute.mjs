// Experiment 01: the Reopen dispute check, run off chain in Node.
//
// The seller seals one record to one buyer with BOTH an ML-KEM-1024 layer and an
// X25519 layer, choosing the two secret values itself. In a dispute the seller
// reveals those two values; an outsider holding only PUBLIC data (the buyer's two
// public keys, the encrypted record, the seller's signed offer and the source's
// public key) re-derives the key, decrypts, and decides who is lying.
// The Native contract will run the same steps; this file is the reference.
import { randomBytes } from 'node:crypto';
import { ml_kem1024 } from '@noble/post-quantum/ml-kem.js';
import { ml_dsa87 } from '@noble/post-quantum/ml-dsa.js';
import { x25519 } from '@noble/curves/ed25519.js';
import { gcm } from '@noble/ciphers/aes.js';
import { hkdf } from '@noble/hashes/hkdf.js';
import { sha256 } from '@noble/hashes/sha2.js';

const enc = new TextEncoder();
const hex = (b) => Buffer.from(b).toString('hex');
const eq = (a, b) => Buffer.from(a).equals(Buffer.from(b));
const cat = (...xs) => new Uint8Array(xs.flatMap((x) => [...x]));

// --- keys ---------------------------------------------------------------
const source = ml_dsa87.keygen(); // the garage: signs records
const buyerKem = ml_kem1024.keygen();
const buyerX = x25519.keygen();
const buyerKeyHash = sha256(cat(buyerKem.publicKey, buyerX.publicKey)); // recorded at purchase

// --- the source signs a record -----------------------------------------
const recordId = enc.encode('VIN-TEST-0001');
const body = enc.encode('Inspection report VIN-TEST-0001: brakes pass, odometer 48,210 km.');
const signed = (b) => cat(new Uint8Array([b.length >> 8, b.length & 255]), b, ml_dsa87.sign(cat(recordId, b), source.secretKey));

// --- the seller seals it (choosing m and the X25519 secret) ------------
function seal(plain, offerId) {
  const m = randomBytes(32);
  const xEph = x25519.utils.randomSecretKey();
  const { cipherText: kemCt, sharedSecret: ssKem } = ml_kem1024.encapsulate(buyerKem.publicKey, m);
  const ssX = x25519.getSharedSecret(xEph, buyerX.publicKey);
  const kek = hkdf(sha256, cat(ssKem, ssX), offerId, enc.encode('reopen-v1 kek'), 32);
  const docKey = randomBytes(32);
  const wrapped = gcm(kek, new Uint8Array(12), offerId).encrypt(docKey);
  const nonce = randomBytes(12);
  const ct = gcm(docKey, nonce, offerId).encrypt(plain);
  const offer = { offerId, kemCtHash: sha256(kemCt), xEphPub: x25519.getPublicKey(xEph), docKeyHash: sha256(docKey), ctHash: sha256(cat(nonce, ct)), recordId };
  return { m, xEph, kemCt, wrapped, nonce, ct, offer };
}

// --- the dispute check (what the Native contract does) ------------------
// Returns 'SELLER_CHEATED', 'BUYER_LOST' or throws REVERT for malformed input.
function judge(offer, delivery, reveal, buyerPub, claimed) {
  if (!eq(sha256(cat(buyerPub.kem, buyerPub.x)), buyerKeyHash)) throw new Error('REVERT: buyer keys do not match the hash recorded at purchase');
  if (!eq(sha256(cat(delivery.nonce, delivery.ct)), offer.ctHash)) throw new Error('REVERT: encrypted record is not the one the seller signed');
  const { cipherText, sharedSecret: ssKem } = ml_kem1024.encapsulate(buyerPub.kem, reveal.m);
  if (!eq(sha256(cipherText), offer.kemCtHash)) return 'SELLER_CHEATED (revealed m does not rebuild the sealed key)';
  if (!eq(x25519.getPublicKey(reveal.xEph), offer.xEphPub)) return 'SELLER_CHEATED (revealed X25519 secret does not match)';
  const ssX = x25519.getSharedSecret(reveal.xEph, buyerPub.x);
  const kek = hkdf(sha256, cat(ssKem, ssX), offer.offerId, enc.encode('reopen-v1 kek'), 32);
  let docKey, plain;
  try { docKey = gcm(kek, new Uint8Array(12), offer.offerId).decrypt(delivery.wrapped); } catch { return 'SELLER_CHEATED (wrapped key does not open)'; }
  if (!eq(sha256(docKey), offer.docKeyHash)) return 'SELLER_CHEATED (document key fingerprint mismatch)';
  try { plain = gcm(docKey, delivery.nonce, offer.offerId).decrypt(delivery.ct); } catch { return 'SELLER_CHEATED (record does not decrypt)'; }
  if (!eq(plain, claimed)) throw new Error('REVERT: buyer\'s claimed plaintext is not what the envelope opens to');
  // EVM side: pqcVerify the source signature over (recordId, body)
  const n = (plain[0] << 8) | plain[1];
  const b = plain.slice(2, 2 + n), sig = plain.slice(2 + n);
  const ok = ml_dsa87.verify(sig, cat(offer.recordId, b), source.publicKey);
  return ok ? 'BUYER_LOST (record carries a valid source signature)' : 'SELLER_CHEATED (source signature invalid)';
}

const pub = { kem: buyerKem.publicKey, x: buyerX.publicKey };
const tryJudge = (label, ...a) => { try { console.log(label.padEnd(34), judge(...a)); } catch (e) { console.log(label.padEnd(34), e.message); } };
const offerId = enc.encode('offer-1');

const honest = seal(signed(body), offerId);
const plainOf = (s) => gcm(gcm(hkdf(sha256, cat(ml_kem1024.decapsulate(s.kemCt, buyerKem.secretKey), x25519.getSharedSecret(buyerX.secretKey, s.offer.xEphPub)), offerId, enc.encode('reopen-v1 kek'), 32), new Uint8Array(12), offerId).decrypt(s.wrapped), s.nonce, offerId).decrypt(s.ct);
console.log('buyer decrypts off chain:          ', new TextDecoder().decode(plainOf(honest).slice(2, 2 + body.length)));

const rv = (s) => ({ m: s.m, xEph: s.xEph });
tryJudge('1 honest seller, buyer disputes:', honest.offer, honest, rv(honest), pub, plainOf(honest));

// Same signature, one digit of the odometer changed by the seller.
const edited = cat(new Uint8Array([body.length >> 8, body.length & 255]), enc.encode('Inspection report VIN-TEST-0001: brakes pass, odometer 18,210 km.'), signed(body).slice(2 + body.length));
const swapped = seal(edited, offerId);
tryJudge('2 seller swaps in an edited record:', swapped.offer, swapped, rv(swapped), pub, plainOf(swapped));

const forgedChunk = { ...honest, ct: Uint8Array.from(honest.ct) };
forgedChunk.ct[5] ^= 1;
tryJudge('3 buyer submits a tampered chunk:', honest.offer, forgedChunk, rv(honest), pub, plainOf(honest));

tryJudge('4 buyer claims a different text:', honest.offer, honest, rv(honest), pub, edited);

const badM = Uint8Array.from(honest.m);
badM[0] ^= 1;
tryJudge('5 seller reveals a wrong m:', honest.offer, honest, { m: badM, xEph: honest.xEph }, pub, plainOf(honest));

const otherBuyer = ml_kem1024.keygen();
tryJudge('6 dispute with someone else\'s key:', honest.offer, honest, rv(honest), { kem: otherBuyer.publicKey, x: buyerX.publicKey }, plainOf(honest));

// A genuine, validly signed report, but for a different car than the offer names.
const otherCar = enc.encode('Inspection report VIN-TEST-0002: brakes fail.');
const otherSigned = cat(new Uint8Array([otherCar.length >> 8, otherCar.length & 255]), otherCar, ml_dsa87.sign(cat(enc.encode('VIN-TEST-0002'), otherCar), source.secretKey));
const wrongCar = seal(otherSigned, offerId);
tryJudge('7 seller sends a different car:', wrongCar.offer, wrongCar, rv(wrongCar), pub, plainOf(wrongCar));
