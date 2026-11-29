// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {FrankPQC} from "./FrankPQC.sol";

/// Short-lived ML-DSA-87 epoch keys, each bound by the sender's long-term key.
///
/// The long-term key is the one QoreChain holds for the sender's account in its PQC
/// registry, read with `pqcKeyStatus` and accepted only with proof of possession.
/// The binding is checked once, here, with `pqcVerify`; reports then need one
/// signature check per message against the epoch key.
contract FrankEpochs {
    bytes internal constant TAG_BIND = "frank-v1/epoch";

    struct Epoch {
        bytes32 pubHash; // keccak256 of the 2,592-byte epoch public key
        uint64 expiresAt; // last block a report may land in
        uint64 registeredAt;
        bool published;
        bytes32 seed; // set by publishSeed after expiry
    }

    mapping(address => mapping(uint32 => Epoch)) internal _epochs;
    mapping(address => uint32) public epochCount;

    event EpochRegistered(address indexed owner, uint32 indexed epochId, uint64 expiresAt, bytes epochPub);
    event SeedPublished(address indexed owner, uint32 indexed epochId, bytes32 seed);

    error NoPqcKey();
    error PossessionNotProven();
    error NotMlDsa87();
    error BadKeyLength();
    error EpochExists();
    error ExpiryNotInFuture();
    error BindingInvalid();
    error UnknownEpoch();
    error EpochStillOpen(uint64 expiresAt);
    error AlreadyPublished();

    /// Exactly the bytes the long-term key signs to bind an epoch key.
    function bindingMessage(address owner, uint32 epochId, uint64 expiresAt, bytes calldata epochPub) public view returns (bytes memory) {
        return abi.encodePacked(TAG_BIND, uint64(block.chainid), address(this), FrankPQC.idOf(owner), epochId, expiresAt, epochPub);
    }

    function register(uint32 epochId, uint64 expiresAt, bytes calldata epochPub, bytes calldata binding) external {
        if (epochPub.length != FrankPQC.PUB_LEN) revert BadKeyLength();
        if (_epochs[msg.sender][epochId].pubHash != bytes32(0)) revert EpochExists();
        if (expiresAt <= block.number) revert ExpiryNotInFuture();

        if (!FrankPQC.VERIFY.pqcVerify(_longTermKey(msg.sender), binding, bindingMessage(msg.sender, epochId, expiresAt, epochPub))) {
            revert BindingInvalid();
        }

        _epochs[msg.sender][epochId] = Epoch({
            pubHash: keccak256(epochPub),
            expiresAt: expiresAt,
            registeredAt: uint64(block.number),
            published: false,
            seed: bytes32(0)
        });
        if (epochId >= epochCount[msg.sender]) epochCount[msg.sender] = epochId + 1;
        emit EpochRegistered(msg.sender, epochId, expiresAt, epochPub);
    }

    /// The account's key in QoreChain's PQC registry, accepted only as ML-DSA-87 with proof of possession.
    function _longTermKey(address owner) internal view returns (bytes memory) {
        (bool registered, uint8 algo, bytes memory longTerm, bool proven) = FrankPQC.STATUS.pqcKeyStatus(owner);
        if (!registered) revert NoPqcKey();
        if (algo != 1) revert NotMlDsa87();
        if (!proven) revert PossessionNotProven();
        return longTerm;
    }

    /// After expiry the owner publishes the seed, so anyone can forge in that epoch
    /// and an old message carries no weight. Whether the seed derives the registered
    /// key is checked off chain (ML-DSA key generation is too costly here).
    function publishSeed(uint32 epochId, bytes32 seed) external {
        Epoch storage e = _epochs[msg.sender][epochId];
        if (e.pubHash == bytes32(0)) revert UnknownEpoch();
        if (block.number <= e.expiresAt) revert EpochStillOpen(e.expiresAt);
        if (e.published) revert AlreadyPublished();
        e.published = true;
        e.seed = seed;
        emit SeedPublished(msg.sender, epochId, seed);
    }

    function epochOf(address owner, uint32 epochId) external view returns (Epoch memory) {
        return _epochs[owner][epochId];
    }
}
