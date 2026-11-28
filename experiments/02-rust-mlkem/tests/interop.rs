// Run `npm run vector` in experiments/ first: it writes vec.json from the browser library.
#[test]
fn rust_matches_the_browser_library_byte_for_byte() {
    let v = std::fs::read_to_string("vec.json").expect("run `npm run vector` in experiments/ first");
    let get = |k: &str| {
        let i = v.find(&format!("\"{}\":\"", k)).unwrap() + k.len() + 4;
        let j = v[i..].find('"').unwrap();
        hex(&v[i..i + j])
    };
    let (ct, ss) = reopen_mlkem::reopen(&get("ek"), &[9u8; 32]).unwrap();
    assert_eq!(ct, get("ct"));
    assert_eq!(ss.to_vec(), get("ss"));
    println!("RUST == NOBLE: ct {} bytes and shared secret match", ct.len());
}

fn hex(s: &str) -> Vec<u8> {
    (0..s.len()).step_by(2).map(|i| u8::from_str_radix(&s[i..i + 2], 16).unwrap()).collect()
}
