// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {FrankPQC} from "./FrankPQC.sol";
import {FrankEpochs} from "./FrankEpochs.sol";

/// Reports of franked messages. A report is a run of consecutive messages from one
/// sender, in one epoch, to the account filing it. For every message the contract
/// checks the epoch window, the epoch key, the sender's ML-DSA-87 signature (with
/// `pqcVerify`) and the conversation order; a public report also checks the
/// commitment against the revealed text.
contract FrankReports {
    bytes internal constant TAG_COMMIT = "frank-v1/commit";
    bytes internal constant TAG_SIGN = "frank-v1/sign";

    FrankEpochs public immutable epochs;

    /// What travels with a message, minus the envelope itself (only its hash is signed).
    struct Post {
        bytes32 commitment;
        bytes32 envHash;
        bytes32 recipient;
        bytes32 prevHash;
        bytes sig;
    }

    /// The opening a public report reveals: the franking key and the text.
    struct Opening {
        bytes32 kf;
        bytes text;
    }

    struct Report {
        address sender;
        address reporter;
        address moderator; // zero for a public report
        uint32 epochId;
        uint16 count;
        uint64 block_;
        bytes32 firstHash;
        bytes32 lastHash;
        bytes32 sealedHash; // keccak256 of the sealed blob, zero for a public report
    }

    Report[] internal _reports;

    event PublicReport(uint256 indexed id, address indexed sender, address indexed reporter, uint32 epochId, bytes[] texts);
    event SealedReport(uint256 indexed id, address indexed sender, address indexed moderator, address reporter, uint32 epochId, bytes sealedBlob);

    error EmptyReport();
    error CountMismatch();
    error UnknownEpoch();
    error WrongEpochKey();
    error ReportedAfterExpiry(uint64 expiresAt);
    error NotTheRecipient(uint256 index);
    error CommitmentMismatch(uint256 index);
    error SignatureInvalid(uint256 index);
    error OutOfOrder(uint256 index);
    error NoModerator();

    constructor(FrankEpochs epochs_) {
        epochs = epochs_;
    }

    function signedBytes(Post calldata p, uint32 epochId) public pure returns (bytes memory) {
        return abi.encodePacked(TAG_SIGN, p.commitment, p.envHash, p.recipient, p.prevHash, epochId);
    }

    function postHash(Post calldata p) public pure returns (bytes32) {
        return sha256(abi.encodePacked(p.commitment, p.envHash));
    }

    function reportPublic(address sender, uint32 epochId, bytes calldata epochPub, Post[] calldata posts, Opening[] calldata openings)
        external
        returns (uint256 id)
    {
        if (openings.length != posts.length) revert CountMismatch();
        for (uint256 i = 0; i < posts.length; i++) {
            if (sha256(abi.encodePacked(TAG_COMMIT, openings[i].kf, openings[i].text)) != posts[i].commitment) revert CommitmentMismatch(i);
        }
        _check(sender, epochId, epochPub, posts);
        id = _record(sender, address(0), epochId, posts, bytes32(0));
        bytes[] memory texts = new bytes[](openings.length);
        for (uint256 i = 0; i < openings.length; i++) texts[i] = openings[i].text;
        emit PublicReport(id, sender, msg.sender, epochId, texts);
    }

    /// The openings go to the moderator sealed with QoreSeal; the moderator checks the
    /// commitments in the browser after opening the blob.
    function reportSealed(address sender, uint32 epochId, bytes calldata epochPub, Post[] calldata posts, address moderator, bytes calldata sealedBlob)
        external
        returns (uint256 id)
    {
        if (moderator == address(0)) revert NoModerator();
        _check(sender, epochId, epochPub, posts);
        id = _record(sender, moderator, epochId, posts, keccak256(sealedBlob));
        emit SealedReport(id, sender, moderator, msg.sender, epochId, sealedBlob);
    }

    function _check(address sender, uint32 epochId, bytes calldata epochPub, Post[] calldata posts) internal view {
        if (posts.length == 0) revert EmptyReport();
        FrankEpochs.Epoch memory e = epochs.epochOf(sender, epochId);
        if (e.pubHash == bytes32(0)) revert UnknownEpoch();
        if (keccak256(epochPub) != e.pubHash) revert WrongEpochKey();
        if (block.number > e.expiresAt) revert ReportedAfterExpiry(e.expiresAt);
        bytes32 me = FrankPQC.idOf(msg.sender);
        for (uint256 i = 0; i < posts.length; i++) {
            if (!FrankPQC.VERIFY.pqcVerify(epochPub, posts[i].sig, signedBytes(posts[i], epochId))) revert SignatureInvalid(i);
            if (posts[i].recipient != me) revert NotTheRecipient(i);
            if (i > 0 && posts[i].prevHash != postHash(posts[i - 1])) revert OutOfOrder(i);
        }
    }

    function _record(address sender, address moderator, uint32 epochId, Post[] calldata posts, bytes32 sealedHash) internal returns (uint256 id) {
        id = _reports.length;
        _reports.push(
            Report({
                sender: sender,
                reporter: msg.sender,
                moderator: moderator,
                epochId: epochId,
                count: uint16(posts.length),
                block_: uint64(block.number),
                firstHash: postHash(posts[0]),
                lastHash: postHash(posts[posts.length - 1]),
                sealedHash: sealedHash
            })
        );
    }

    function reportCount() external view returns (uint256) {
        return _reports.length;
    }

    function reportAt(uint256 id) external view returns (Report memory) {
        return _reports[id];
    }
}
