//! Rebuild an ML-KEM-1024 encapsulation from a recipient's public key and the
//! revealed 32-byte opening value `m`. This is the computation Lue's Native
//! contract runs during a dispute; this crate checks that it compiles to
//! wasm32 and agrees byte for byte with the browser library.

use ml_kem::array::Array;
use ml_kem::{B32, EncapsulateDeterministic, EncodedSizeUser, KemCore, MlKem1024};

/// Returns `(ciphertext, shared_secret)` for `ek_bytes` and `m`, or `None` when
/// the key is not a well-formed 1568-byte ML-KEM-1024 encapsulation key.
pub fn rebuild(ek_bytes: &[u8], m: &[u8; 32]) -> Option<(Vec<u8>, [u8; 32])> {
    type Ek = <MlKem1024 as KemCore>::EncapsulationKey;
    let arr = Array::try_from(ek_bytes).ok()?;
    let ek = Ek::from_bytes(&arr);
    let mm: B32 = Array::from(*m);
    let (ct, ss) = ek.encapsulate_deterministic(&mm).ok()?;
    let mut s = [0u8; 32];
    s.copy_from_slice(&ss);
    Some((ct.to_vec(), s))
}

/// Exported so the wasm build keeps `rebuild` and its dependencies in the binary.
#[unsafe(no_mangle)]
pub extern "C" fn probe(p: *const u8, n: usize) -> u32 {
    let ek = unsafe { core::slice::from_raw_parts(p, n) };
    rebuild(ek, &[7u8; 32]).map(|(c, _)| c.len() as u32).unwrap_or(0)
}

#[cfg(test)]
mod tests {
    use super::rebuild;
    use ml_kem::{EncodedSizeUser, KemCore, MlKem1024};

    #[test]
    fn same_opening_value_gives_the_same_ciphertext() {
        let (_dk, ek) = MlKem1024::generate(&mut rand::thread_rng());
        let b = ek.as_bytes();
        let a = rebuild(&b, &[9u8; 32]).unwrap();
        let c = rebuild(&b, &[9u8; 32]).unwrap();
        assert_eq!(a, c);
        assert_eq!(a.0.len(), 1568);
    }

    #[test]
    fn a_different_opening_value_gives_a_different_ciphertext() {
        let (_dk, ek) = MlKem1024::generate(&mut rand::thread_rng());
        let b = ek.as_bytes();
        assert_ne!(rebuild(&b, &[9u8; 32]).unwrap().0, rebuild(&b, &[8u8; 32]).unwrap().0);
    }

    #[test]
    fn a_short_key_is_refused() {
        assert!(rebuild(&[0u8; 100], &[9u8; 32]).is_none());
    }
}
