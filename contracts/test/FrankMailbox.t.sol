// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test, Vm} from "forge-std/Test.sol";
import {FrankMailbox} from "../src/FrankMailbox.sol";

contract FrankMailboxTest is Test {
    FrankMailbox box = new FrankMailbox();
    address alice = makeAddr("alice");
    address bob = makeAddr("bob");

    event KeyPublished(address indexed account, bytes32 x25519);
    event Posted(address indexed to, address indexed from, uint256 indexed nonce, bytes sealedPost);

    function test_publishesAnX25519Key() public {
        vm.expectEmit(true, false, false, true);
        emit KeyPublished(bob, bytes32(uint256(5)));
        vm.prank(bob);
        box.publishKey(bytes32(uint256(5)));
        assertEq(box.x25519Of(bob), bytes32(uint256(5)));
    }

    function test_aKeyCanBeReplaced() public {
        vm.startPrank(bob);
        box.publishKey(bytes32(uint256(5)));
        box.publishKey(bytes32(uint256(6)));
        vm.stopPrank();
        assertEq(box.x25519Of(bob), bytes32(uint256(6)));
    }

    function test_refusesAnEmptyKey() public {
        vm.prank(bob);
        vm.expectRevert(FrankMailbox.EmptyKey.selector);
        box.publishKey(bytes32(0));
    }

    function test_postsEmitTheBlobAddressedToTheRecipient() public {
        bytes memory blob = hex"0102030405";
        vm.expectEmit(true, true, true, true);
        emit Posted(bob, alice, 0, blob);
        vm.prank(alice);
        box.post(bob, blob);
        assertEq(box.sentCount(alice), 1);
    }

    function test_noncesCountPerSender() public {
        vm.startPrank(alice);
        box.post(bob, hex"01");
        box.post(bob, hex"02");
        vm.stopPrank();
        vm.recordLogs();
        vm.prank(alice);
        box.post(bob, hex"03");
        Vm.Log[] memory logs = vm.getRecordedLogs();
        assertEq(uint256(logs[0].topics[3]), 2);
        assertEq(box.sentCount(alice), 3);
    }

    function test_refusesAnEmptyPost() public {
        vm.prank(alice);
        vm.expectRevert(FrankMailbox.EmptyPost.selector);
        box.post(bob, "");
    }

    function test_refusesAPostWithNoRecipient() public {
        vm.prank(alice);
        vm.expectRevert(FrankMailbox.NoRecipient.selector);
        box.post(address(0), hex"01");
    }

    function test_refusesAnOversizedPost() public {
        bytes memory big = new bytes(16_385);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(FrankMailbox.PostTooLarge.selector, 16_385));
        box.post(bob, big);
    }

    function test_acceptsAPostAtTheSizeLimit() public {
        vm.prank(alice);
        box.post(bob, new bytes(16_384));
    }
}
