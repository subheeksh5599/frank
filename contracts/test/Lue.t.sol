// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {LueEpochs} from "../src/LueEpochs.sol";
import {LueReports} from "../src/LueReports.sol";

/// Stand-in for pqcVerify at 0x0A01 in Foundry's EVM, which has no QoreChain precompiles.
/// A "signature" here is keccak256(pubkey, message) padded to 4,627 bytes, so the tests
/// check every byte the contracts put into the signed message. Real ML-DSA-87 signatures
/// are checked against the live precompile by chain/e2e.mjs.
contract FakeVerify {
    fallback(bytes calldata input) external returns (bytes memory) {
        (bytes memory pub, bytes memory sig, bytes memory message) = abi.decode(input[4:], (bytes, bytes, bytes));
        bool ok = sig.length == 4627 && pub.length == 2592 && bytes32(sig) == keccak256(abi.encodePacked(pub, message));
        return abi.encode(ok);
    }
}

/// Stand-in for pqcKeyStatus at 0x0A02.
contract FakeStatus {
    struct S {
        bool registered;
        uint8 algo;
        bytes pub;
        bool proven;
    }

    mapping(address => S) public s;

    function set(address a, bool registered, uint8 algo, bytes calldata pub, bool proven) external {
        s[a] = S(registered, algo, pub, proven);
    }

    fallback(bytes calldata input) external returns (bytes memory) {
        address a = abi.decode(input[4:], (address));
        S memory x = s[a];
        return abi.encode(x.registered, x.algo, x.pub, x.proven);
    }
}

abstract contract LueBase is Test {
    LueEpochs epochs;
    LueReports reports;
    FakeStatus status = FakeStatus(address(0x0A02));

    address alice = makeAddr("alice");
    address bob = makeAddr("bob");
    address carol = makeAddr("carol");
    address moderator = makeAddr("moderator");

    bytes aliceLongTerm;
    bytes epochPub;
    uint32 constant EPOCH = 1;
    uint64 expiresAt;

    function setUp() public virtual {
        vm.chainId(9800);
        vm.roll(1_000);
        vm.etch(address(0x0A01), type(FakeVerify).runtimeCode);
        vm.etch(address(0x0A02), type(FakeStatus).runtimeCode);
        epochs = new LueEpochs();
        reports = new LueReports(epochs);
        aliceLongTerm = key("alice long-term");
        epochPub = key("alice epoch 1");
        status.set(alice, true, 1, aliceLongTerm, true);
        expiresAt = uint64(block.number + 600);
    }

    function key(string memory label) internal pure returns (bytes memory k) {
        k = new bytes(2592);
        bytes32 h = keccak256(bytes(label));
        for (uint256 i = 0; i < 32; i++) k[i] = h[i];
    }

    function fakeSign(bytes memory pub, bytes memory message) internal pure returns (bytes memory sig) {
        sig = new bytes(4627);
        bytes32 h = keccak256(abi.encodePacked(pub, message));
        for (uint256 i = 0; i < 32; i++) sig[i] = h[i];
    }

    function bindingFor(address owner, uint32 id, uint64 exp, bytes memory pub, bytes memory signer) internal view returns (bytes memory) {
        bytes memory m = abi.encodePacked("lue-frank-v1/epoch", uint64(block.chainid), address(epochs), bytes32(uint256(uint160(owner))), id, exp, pub);
        return fakeSign(signer, m);
    }

    function registerAliceEpoch() internal {
        vm.prank(alice);
        epochs.register(EPOCH, expiresAt, epochPub, bindingFor(alice, EPOCH, expiresAt, epochPub, aliceLongTerm));
    }

    function commitOf(bytes32 kf, bytes memory text) internal pure returns (bytes32) {
        return sha256(abi.encodePacked("lue-frank-v1/commit", kf, text));
    }

    /// Frank `texts` from alice to `to` as one conversation, signed with `signer`.
    function frank(address to, string[] memory texts, bytes memory signer)
        internal
        view
        returns (LueReports.Post[] memory posts, LueReports.Opening[] memory openings)
    {
        posts = new LueReports.Post[](texts.length);
        openings = new LueReports.Opening[](texts.length);
        bytes32 prev = bytes32(0);
        for (uint256 i = 0; i < texts.length; i++) {
            bytes32 kf = keccak256(abi.encodePacked("kf", i, texts[i]));
            bytes memory text = bytes(texts[i]);
            bytes32 c = commitOf(kf, text);
            bytes32 envHash = sha256(abi.encodePacked("envelope", i, text));
            bytes32 rid = bytes32(uint256(uint160(to)));
            bytes memory m = abi.encodePacked("lue-frank-v1/sign", c, envHash, rid, prev, EPOCH);
            posts[i] = LueReports.Post({commitment: c, envHash: envHash, recipient: rid, prevHash: prev, sig: fakeSign(signer, m)});
            openings[i] = LueReports.Opening({kf: kf, text: text});
            prev = sha256(abi.encodePacked(c, envHash));
        }
    }

    function three() internal pure returns (string[] memory t) {
        t = new string[](3);
        t[0] = "Pay me by Friday.";
        t[1] = "Or I post the photos.";
        t[2] = "Last warning.";
    }
}

contract LueEpochsTest is LueBase {
    function test_registersAnEpochBoundByTheLongTermKey() public {
        registerAliceEpoch();
        LueEpochs.Epoch memory e = epochs.epochOf(alice, EPOCH);
        assertEq(e.pubHash, keccak256(epochPub));
        assertEq(e.expiresAt, expiresAt);
        assertEq(e.registeredAt, block.number);
        assertEq(epochs.epochCount(alice), EPOCH + 1);
    }

    function test_refusesABindingSignedByAnotherKey() public {
        bytes memory binding = bindingFor(alice, EPOCH, expiresAt, epochPub, key("mallory"));
        vm.prank(alice);
        vm.expectRevert(LueEpochs.BindingInvalid.selector);
        epochs.register(EPOCH, expiresAt, epochPub, binding);
    }

    function test_refusesABindingMadeForAnotherAccount() public {
        status.set(carol, true, 1, aliceLongTerm, true);
        bytes memory binding = bindingFor(alice, EPOCH, expiresAt, epochPub, aliceLongTerm);
        vm.prank(carol);
        vm.expectRevert(LueEpochs.BindingInvalid.selector);
        epochs.register(EPOCH, expiresAt, epochPub, binding);
    }

    function test_refusesABindingForADifferentExpiry() public {
        bytes memory binding = bindingFor(alice, EPOCH, expiresAt, epochPub, aliceLongTerm);
        vm.prank(alice);
        vm.expectRevert(LueEpochs.BindingInvalid.selector);
        epochs.register(EPOCH, expiresAt + 1000, epochPub, binding);
    }

    function test_refusesABindingFromAnotherDeployment() public {
        LueEpochs other = new LueEpochs();
        bytes memory binding = bindingFor(alice, EPOCH, expiresAt, epochPub, aliceLongTerm); // made for `epochs`
        vm.prank(alice);
        vm.expectRevert(LueEpochs.BindingInvalid.selector);
        other.register(EPOCH, expiresAt, epochPub, binding);
    }

    function test_refusesAnAccountWithoutAChainKey() public {
        vm.prank(bob);
        vm.expectRevert(LueEpochs.NoPqcKey.selector);
        epochs.register(EPOCH, expiresAt, epochPub, new bytes(4627));
    }

    function test_refusesAKeyWithoutProofOfPossession() public {
        // A copied public key registered without a proof must not let carol pass as alice.
        status.set(carol, true, 1, aliceLongTerm, false);
        vm.prank(carol);
        vm.expectRevert(LueEpochs.PossessionNotProven.selector);
        epochs.register(EPOCH, expiresAt, epochPub, bindingFor(carol, EPOCH, expiresAt, epochPub, aliceLongTerm));
    }

    function test_refusesANonMlDsaKey() public {
        status.set(carol, true, 2, aliceLongTerm, true);
        vm.prank(carol);
        vm.expectRevert(LueEpochs.NotMlDsa87.selector);
        epochs.register(EPOCH, expiresAt, epochPub, new bytes(4627));
    }

    function test_refusesAWrongSizedEpochKey() public {
        vm.prank(alice);
        vm.expectRevert(LueEpochs.BadKeyLength.selector);
        epochs.register(EPOCH, expiresAt, new bytes(100), new bytes(4627));
    }

    function test_refusesAnExpiryInThePast() public {
        uint64 past = uint64(block.number);
        bytes memory binding = bindingFor(alice, EPOCH, past, epochPub, aliceLongTerm);
        vm.prank(alice);
        vm.expectRevert(LueEpochs.ExpiryNotInFuture.selector);
        epochs.register(EPOCH, past, epochPub, binding);
    }

    function test_refusesReregisteringAnEpoch() public {
        registerAliceEpoch();
        bytes memory other = key("alice epoch 1 again");
        bytes memory binding = bindingFor(alice, EPOCH, expiresAt, other, aliceLongTerm);
        vm.prank(alice);
        vm.expectRevert(LueEpochs.EpochExists.selector);
        epochs.register(EPOCH, expiresAt, other, binding);
    }

    function test_publishesTheSeedOnlyAfterExpiry() public {
        registerAliceEpoch();
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(LueEpochs.EpochStillOpen.selector, expiresAt));
        epochs.publishSeed(EPOCH, bytes32(uint256(7)));

        vm.roll(expiresAt + 1);
        vm.prank(alice);
        epochs.publishSeed(EPOCH, bytes32(uint256(7)));
        LueEpochs.Epoch memory e = epochs.epochOf(alice, EPOCH);
        assertTrue(e.published);
        assertEq(e.seed, bytes32(uint256(7)));

        vm.prank(alice);
        vm.expectRevert(LueEpochs.AlreadyPublished.selector);
        epochs.publishSeed(EPOCH, bytes32(uint256(8)));
    }

    function test_onlyTheOwnerPublishesItsSeed() public {
        registerAliceEpoch();
        vm.roll(expiresAt + 1);
        vm.prank(bob);
        vm.expectRevert(LueEpochs.UnknownEpoch.selector);
        epochs.publishSeed(EPOCH, bytes32(uint256(7)));
    }
}

contract LueReportsTest is LueBase {
    function setUp() public override {
        super.setUp();
        registerAliceEpoch();
    }

    function test_publicReportOfThreeMessagesIsRecorded() public {
        (LueReports.Post[] memory posts, LueReports.Opening[] memory openings) = frank(bob, three(), epochPub);
        vm.prank(bob);
        uint256 id = reports.reportPublic(alice, EPOCH, epochPub, posts, openings);
        LueReports.Report memory r = reports.reportAt(id);
        assertEq(r.sender, alice);
        assertEq(r.reporter, bob);
        assertEq(r.moderator, address(0));
        assertEq(r.count, 3);
        assertEq(r.block_, block.number);
        assertEq(reports.reportCount(), 1);
    }

    function test_sealedReportIsRecordedWithoutTheText() public {
        (LueReports.Post[] memory posts,) = frank(bob, three(), epochPub);
        bytes memory blob = hex"deadbeef";
        vm.prank(bob);
        uint256 id = reports.reportSealed(alice, EPOCH, epochPub, posts, moderator, blob);
        LueReports.Report memory r = reports.reportAt(id);
        assertEq(r.moderator, moderator);
        assertEq(r.sealedHash, keccak256(blob));
    }

    function test_anEditedWordIsRefused() public {
        (LueReports.Post[] memory posts, LueReports.Opening[] memory openings) = frank(bob, three(), epochPub);
        openings[0].text = bytes("Pay me by Monday.");
        vm.prank(bob);
        vm.expectRevert(abi.encodeWithSelector(LueReports.CommitmentMismatch.selector, 0));
        reports.reportPublic(alice, EPOCH, epochPub, posts, openings);
    }

    function test_aWrongFrankingKeyIsRefused() public {
        (LueReports.Post[] memory posts, LueReports.Opening[] memory openings) = frank(bob, three(), epochPub);
        openings[2].kf = bytes32(uint256(1));
        vm.prank(bob);
        vm.expectRevert(abi.encodeWithSelector(LueReports.CommitmentMismatch.selector, 2));
        reports.reportPublic(alice, EPOCH, epochPub, posts, openings);
    }

    function test_droppingTheMiddleMessageIsRefused() public {
        (LueReports.Post[] memory posts, LueReports.Opening[] memory openings) = frank(bob, three(), epochPub);
        LueReports.Post[] memory p2 = new LueReports.Post[](2);
        LueReports.Opening[] memory o2 = new LueReports.Opening[](2);
        (p2[0], p2[1], o2[0], o2[1]) = (posts[0], posts[2], openings[0], openings[2]);
        vm.prank(bob);
        vm.expectRevert(abi.encodeWithSelector(LueReports.OutOfOrder.selector, 1));
        reports.reportPublic(alice, EPOCH, epochPub, p2, o2);
    }

    function test_reorderingIsRefused() public {
        (LueReports.Post[] memory posts, LueReports.Opening[] memory openings) = frank(bob, three(), epochPub);
        (posts[0], posts[1]) = (posts[1], posts[0]);
        (openings[0], openings[1]) = (openings[1], openings[0]);
        vm.prank(bob);
        vm.expectRevert(abi.encodeWithSelector(LueReports.OutOfOrder.selector, 1));
        reports.reportPublic(alice, EPOCH, epochPub, posts, openings);
    }

    function test_aMessageClaimedAsSentToSomeoneElseIsRefused() public {
        (LueReports.Post[] memory posts, LueReports.Opening[] memory openings) = frank(bob, three(), epochPub);
        posts[0].recipient = bytes32(uint256(uint160(carol)));
        vm.prank(carol);
        vm.expectRevert(abi.encodeWithSelector(LueReports.SignatureInvalid.selector, 0));
        reports.reportPublic(alice, EPOCH, epochPub, posts, openings);
    }

    function test_onlyTheRecipientCanReport() public {
        (LueReports.Post[] memory posts, LueReports.Opening[] memory openings) = frank(bob, three(), epochPub);
        vm.prank(carol);
        vm.expectRevert(abi.encodeWithSelector(LueReports.NotTheRecipient.selector, 0));
        reports.reportPublic(alice, EPOCH, epochPub, posts, openings);
    }

    function test_theSignatureMovedToAnotherEnvelopeIsRefused() public {
        (LueReports.Post[] memory posts, LueReports.Opening[] memory openings) = frank(bob, three(), epochPub);
        posts[0].envHash = sha256("a different envelope");
        vm.prank(bob);
        vm.expectRevert(abi.encodeWithSelector(LueReports.SignatureInvalid.selector, 0));
        reports.reportPublic(alice, EPOCH, epochPub, posts, openings);
    }

    function test_aKeyAliceNeverBoundCannotSignAsAlice() public {
        bytes memory mallory = key("mallory epoch");
        (LueReports.Post[] memory posts, LueReports.Opening[] memory openings) = frank(bob, three(), mallory);
        vm.prank(bob);
        vm.expectRevert(LueReports.WrongEpochKey.selector);
        reports.reportPublic(alice, EPOCH, mallory, posts, openings);
    }

    function test_aSignatureByAnUnboundKeyWithTheRightPubIsRefused() public {
        (LueReports.Post[] memory posts, LueReports.Opening[] memory openings) = frank(bob, three(), key("mallory epoch"));
        vm.prank(bob);
        vm.expectRevert(abi.encodeWithSelector(LueReports.SignatureInvalid.selector, 0));
        reports.reportPublic(alice, EPOCH, epochPub, posts, openings);
    }

    function test_aLateReportIsRefused() public {
        (LueReports.Post[] memory posts, LueReports.Opening[] memory openings) = frank(bob, three(), epochPub);
        vm.roll(expiresAt + 1);
        vm.prank(bob);
        vm.expectRevert(abi.encodeWithSelector(LueReports.ReportedAfterExpiry.selector, expiresAt));
        reports.reportPublic(alice, EPOCH, epochPub, posts, openings);
    }

    function test_aReportOnTheLastBlockOfTheWindowIsAccepted() public {
        (LueReports.Post[] memory posts, LueReports.Opening[] memory openings) = frank(bob, three(), epochPub);
        vm.roll(expiresAt);
        vm.prank(bob);
        reports.reportPublic(alice, EPOCH, epochPub, posts, openings);
    }

    function test_aForgeryAfterTheSeedIsPublishedIsRefused() public {
        vm.roll(expiresAt + 1);
        vm.prank(alice);
        epochs.publishSeed(EPOCH, bytes32(uint256(7)));
        // Anyone holding the seed can now sign in epoch 1; the window has closed, so it counts for nothing.
        (LueReports.Post[] memory posts, LueReports.Opening[] memory openings) = frank(bob, three(), epochPub);
        vm.prank(bob);
        vm.expectRevert(abi.encodeWithSelector(LueReports.ReportedAfterExpiry.selector, expiresAt));
        reports.reportPublic(alice, EPOCH, epochPub, posts, openings);
    }

    function test_anUnknownEpochIsRefused() public {
        (LueReports.Post[] memory posts, LueReports.Opening[] memory openings) = frank(bob, three(), epochPub);
        vm.prank(bob);
        vm.expectRevert(LueReports.UnknownEpoch.selector);
        reports.reportPublic(carol, EPOCH, epochPub, posts, openings);
    }

    function test_anEmptyReportIsRefused() public {
        vm.prank(bob);
        vm.expectRevert(LueReports.EmptyReport.selector);
        reports.reportPublic(alice, EPOCH, epochPub, new LueReports.Post[](0), new LueReports.Opening[](0));
    }

    function test_openingsMustMatchPosts() public {
        (LueReports.Post[] memory posts,) = frank(bob, three(), epochPub);
        vm.prank(bob);
        vm.expectRevert(LueReports.CountMismatch.selector);
        reports.reportPublic(alice, EPOCH, epochPub, posts, new LueReports.Opening[](1));
    }

    function test_aSealedReportNeedsAModerator() public {
        (LueReports.Post[] memory posts,) = frank(bob, three(), epochPub);
        vm.prank(bob);
        vm.expectRevert(LueReports.NoModerator.selector);
        reports.reportSealed(alice, EPOCH, epochPub, posts, address(0), hex"00");
    }

    function test_aSealedReportStillChecksSignaturesAndOrder() public {
        (LueReports.Post[] memory posts,) = frank(bob, three(), epochPub);
        (posts[1], posts[2]) = (posts[2], posts[1]);
        vm.prank(bob);
        vm.expectRevert(abi.encodeWithSelector(LueReports.OutOfOrder.selector, 1));
        reports.reportSealed(alice, EPOCH, epochPub, posts, moderator, hex"00");
    }

    function testFuzz_anyChangedByteOfTheTextIsRefused(uint8 at, uint8 flip) public {
        (LueReports.Post[] memory posts, LueReports.Opening[] memory openings) = frank(bob, three(), epochPub);
        uint256 i = uint256(at) % openings[1].text.length;
        vm.assume(flip != 0);
        openings[1].text[i] = bytes1(uint8(openings[1].text[i]) ^ flip);
        vm.prank(bob);
        vm.expectRevert(abi.encodeWithSelector(LueReports.CommitmentMismatch.selector, 1));
        reports.reportPublic(alice, EPOCH, epochPub, posts, openings);
    }
}
