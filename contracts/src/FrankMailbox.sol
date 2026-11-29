// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// Delivery for Frank messages. A message travels as one QoreSeal envelope sealed to
/// the recipient, holding the whole franked post: the inner envelope, the commitment
/// and the sender's signature. The chain sees who wrote to whom and an opaque blob;
/// the signature stays private to the recipient, so it proves nothing to anyone else
/// unless the recipient files a report while the epoch is open.
///
/// Recipients seal to two keys: their ML-KEM-1024 key from QoreChain's KEM registry,
/// and the X25519 key they publish here.
contract FrankMailbox {
    uint256 public constant MAX_BLOB = 16_384;

    mapping(address => bytes32) public x25519Of;
    mapping(address => uint256) public sentCount;

    event KeyPublished(address indexed account, bytes32 x25519);
    event Posted(address indexed to, address indexed from, uint256 indexed nonce, bytes sealedPost);

    error EmptyKey();
    error EmptyPost();
    error PostTooLarge(uint256 size);
    error NoRecipient();

    function publishKey(bytes32 x25519) external {
        if (x25519 == bytes32(0)) revert EmptyKey();
        x25519Of[msg.sender] = x25519;
        emit KeyPublished(msg.sender, x25519);
    }

    function post(address to, bytes calldata sealedPost) external {
        if (to == address(0)) revert NoRecipient();
        if (sealedPost.length == 0) revert EmptyPost();
        if (sealedPost.length > MAX_BLOB) revert PostTooLarge(sealedPost.length);
        uint256 nonce = sentCount[msg.sender]++;
        emit Posted(to, msg.sender, nonce, sealedPost);
    }
}
