// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// QoreChain's post-quantum precompiles (active on qorechain-diana).
interface IQorePQC {
    function pqcVerify(bytes calldata pubkey, bytes calldata signature, bytes calldata message) external view returns (bool);
    function pqcKeyStatus(address account) external view returns (bool, uint8, bytes memory, bool);
}

library FrankPQC {
    IQorePQC internal constant VERIFY = IQorePQC(address(0x0A01));
    IQorePQC internal constant STATUS = IQorePQC(address(0x0A02));
    uint256 internal constant PUB_LEN = 2592;
    uint256 internal constant SIG_LEN = 4627;

    /// A sender or recipient identity is its account, left-padded to 32 bytes.
    function idOf(address a) internal pure returns (bytes32) {
        return bytes32(uint256(uint160(a)));
    }
}
