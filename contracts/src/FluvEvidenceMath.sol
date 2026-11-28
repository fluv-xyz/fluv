// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// @title FluvEvidenceMath
/// @notice Pure helpers for Fluv evidence reports: how one report line becomes a Merkle leaf, how a proof is checked
///         against a report's sources root, and the reason bits returned by FluvReportLedger.checkAnchor.
/// @dev Leaves are hashed twice (keccak256(bytes.concat(keccak256(abi.encode(...))))) so a 64-byte inner node can never
///      be presented as a leaf. Pairs are hashed in sorted order, so a proof is a plain list of sibling hashes.
///      The site computes the same values in TypeScript (src/lib/report/merkle.ts); tests check both against each other.
library FluvEvidenceMath {
    // Reason bits for checkAnchor / checkSupersede. Zero means the call would succeed.
    uint256 internal constant R_TOKEN_NO_CODE = 1 << 0; // the token address holds no contract code
    uint256 internal constant R_ZERO_DIGEST = 1 << 1; // report digest is zero
    uint256 internal constant R_ZERO_ROOT = 1 << 2; // sources root is zero
    uint256 internal constant R_FUTURE_BLOCK = 1 << 3; // data block is above the current chain block
    uint256 internal constant R_STALE_BLOCK = 1 << 4; // data block is older than MAX_LAG blocks
    uint256 internal constant R_REPEATED = 1 << 5; // this author already anchored this digest
    uint256 internal constant R_BAD_SCHEMA = 1 << 6; // schema version is zero
    uint256 internal constant R_NO_REPORT = 1 << 7; // the report to supersede does not exist
    uint256 internal constant R_NOT_AUTHOR = 1 << 8; // caller is not the author of that report
    uint256 internal constant R_CLOSED = 1 << 9; // that report was already superseded or retracted
    uint256 internal constant R_OLDER_BLOCK = 1 << 10; // the new version reads an older block than the one it replaces
    uint256 internal constant R_ZERO_TOKEN = 1 << 11; // token is the zero address

    /// @notice Leaf of one report line.
    /// @param section 1 market, 2 contract, 3 holders, 4 risk indicators, 5 identity
    /// @param key keccak256 of the line key (e.g. keccak256("contract.owner"))
    /// @param value keccak256 of the value exactly as shown in the report JSON
    /// @param source keccak256 of the source URL / method id
    /// @param checkedAt unix seconds when the source was read
    function leaf(uint8 section, bytes32 key, bytes32 value, bytes32 source, uint64 checkedAt) internal pure returns (bytes32) {
        return keccak256(bytes.concat(keccak256(abi.encode(section, key, value, source, checkedAt))));
    }

    function hashPair(bytes32 a, bytes32 b) internal pure returns (bytes32 h) {
        (bytes32 lo, bytes32 hi) = a < b ? (a, b) : (b, a);
        assembly ("memory-safe") {
            mstore(0x00, lo)
            mstore(0x20, hi)
            h := keccak256(0x00, 0x40)
        }
    }

    /// @notice Root reached from `leafHash` by folding `proof` in.
    function processProof(bytes32[] memory proof, bytes32 leafHash) internal pure returns (bytes32 h) {
        h = leafHash;
        for (uint256 i = 0; i < proof.length; ++i) h = hashPair(h, proof[i]);
    }

    function verify(bytes32[] memory proof, bytes32 expected, bytes32 leafHash) internal pure returns (bool) {
        return expected != bytes32(0) && processProof(proof, leafHash) == expected;
    }

    /// @notice Root of a list of leaves (pairs in order; an odd last node moves up unchanged). Used by tests and as the
    ///         reference for the site's TypeScript builder. Never called on chain by the ledger.
    function root(bytes32[] memory leaves) internal pure returns (bytes32) {
        uint256 n = leaves.length;
        if (n == 0) return bytes32(0);
        bytes32[] memory level = leaves;
        while (n > 1) {
            uint256 m = (n + 1) / 2;
            bytes32[] memory next = new bytes32[](m);
            for (uint256 i = 0; i < n / 2; ++i) next[i] = hashPair(level[2 * i], level[2 * i + 1]);
            if (n % 2 == 1) next[m - 1] = level[n - 1];
            level = next;
            n = m;
        }
        return level[0];
    }
}
