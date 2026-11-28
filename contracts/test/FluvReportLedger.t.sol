// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {FluvReportLedger} from "../src/FluvReportLedger.sol";
import {FluvEvidenceMath as M} from "../src/FluvEvidenceMath.sol";
import {FluvPlainToken, FluvArbSysMock} from "./FluvMocks.sol";

/// Harness so library functions can be called with memory arrays.
contract FluvMathHarness {
    function root(bytes32[] memory leaves) external pure returns (bytes32) {
        return M.root(leaves);
    }

    function verify(bytes32[] memory proof, bytes32 r, bytes32 leaf) external pure returns (bool) {
        return M.verify(proof, r, leaf);
    }
}

contract FluvReportLedgerTest is Test {
    FluvReportLedger ledger;
    FluvPlainToken token;
    FluvMathHarness h;
    address alice = address(0xA11CE);
    address bob = address(0xB0B);
    uint64 blk;

    function setUp() public {
        vm.roll(10_000_000);
        ledger = new FluvReportLedger();
        token = new FluvPlainToken(alice, 1e24);
        h = new FluvMathHarness();
        blk = uint64(block.number - 10);
    }

    function _anchor(address who, bytes32 digest) internal returns (uint256) {
        vm.prank(who);
        return ledger.anchor(address(token), blk, digest, keccak256(abi.encode(digest, "root")), 1);
    }

    // ---------------------------------------------------------------- anchor

    function test_anchor_storesAndEmits() public {
        vm.expectEmit(true, true, true, true);
        emit FluvReportLedger.ReportAnchored(1, address(token), alice, bytes32(uint256(7)), keccak256(abi.encode(bytes32(uint256(7)), "root")), blk, 1, 1, 0);
        uint256 id = _anchor(alice, bytes32(uint256(7)));
        assertEq(id, 1);
        FluvReportLedger.Report memory r = ledger.getReport(1);
        assertEq(r.token, address(token));
        assertEq(r.author, alice);
        assertEq(r.version, 1);
        assertEq(r.dataBlock, blk);
        assertEq(ledger.reportCount(), 1);
        assertEq(ledger.latestOf(address(token), alice), 1);
        assertEq(ledger.tokenReportCount(address(token)), 1);
        assertTrue(ledger.anchoredDigest(alice, bytes32(uint256(7))));
    }

    function test_anchor_refusesEOAToken() public {
        uint256 r = ledger.checkAnchor(alice, bob, blk, bytes32(uint256(1)), bytes32(uint256(2)), 1);
        assertEq(r, M.R_TOKEN_NO_CODE);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(FluvReportLedger.Refused.selector, M.R_TOKEN_NO_CODE));
        ledger.anchor(bob, blk, bytes32(uint256(1)), bytes32(uint256(2)), 1);
    }

    function test_anchor_refusesZeros() public {
        uint256 r = ledger.checkAnchor(alice, address(0), blk, bytes32(0), bytes32(0), 0);
        assertEq(r, M.R_ZERO_TOKEN | M.R_ZERO_DIGEST | M.R_ZERO_ROOT | M.R_BAD_SCHEMA);
        vm.prank(alice);
        vm.expectRevert();
        ledger.anchor(address(0), blk, bytes32(0), bytes32(0), 0);
    }

    function test_anchor_refusesFutureBlock() public {
        uint64 future = uint64(block.number + 1);
        assertEq(ledger.checkAnchor(alice, address(token), future, bytes32(uint256(1)), bytes32(uint256(2)), 1), M.R_FUTURE_BLOCK);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(FluvReportLedger.Refused.selector, M.R_FUTURE_BLOCK));
        ledger.anchor(address(token), future, bytes32(uint256(1)), bytes32(uint256(2)), 1);
    }

    function test_anchor_refusesStaleBlock() public {
        uint64 old = uint64(block.number - ledger.MAX_LAG() - 1);
        assertEq(ledger.checkAnchor(alice, address(token), old, bytes32(uint256(1)), bytes32(uint256(2)), 1), M.R_STALE_BLOCK);
        // exactly MAX_LAG behind is still accepted
        uint64 edge = uint64(block.number - ledger.MAX_LAG());
        assertEq(ledger.checkAnchor(alice, address(token), edge, bytes32(uint256(1)), bytes32(uint256(2)), 1), 0);
    }

    function test_anchor_refusesRepeatedDigestSameAuthor_allowsOtherAuthor() public {
        _anchor(alice, bytes32(uint256(9)));
        assertEq(ledger.checkAnchor(alice, address(token), blk, bytes32(uint256(9)), bytes32(uint256(2)), 1), M.R_REPEATED);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(FluvReportLedger.Refused.selector, M.R_REPEATED));
        ledger.anchor(address(token), blk, bytes32(uint256(9)), bytes32(uint256(2)), 1);
        // Bob can anchor the same digest: he checked the same facts independently.
        assertEq(_anchor(bob, bytes32(uint256(9))), 2);
    }

    function test_currentBlock_usesArbSysWhenPresent() public {
        FluvArbSysMock mock = new FluvArbSysMock();
        vm.etch(address(0x64), address(mock).code);
        FluvArbSysMock(address(0x64)).set(50_000_000);
        assertEq(ledger.currentBlock(), 50_000_000);
        // block.number (10,000,000) would make this a future block; the L2 number accepts it.
        assertEq(ledger.checkAnchor(alice, address(token), 49_999_000, bytes32(uint256(1)), bytes32(uint256(2)), 1), 0);
        assertEq(ledger.checkAnchor(alice, address(token), 50_000_001, bytes32(uint256(1)), bytes32(uint256(2)), 1), M.R_FUTURE_BLOCK);
    }

    function test_currentBlock_fallsBackWhenArbSysAnswersEmpty() public {
        vm.etch(address(0x64), hex"00"); // STOP: success with empty return data
        assertEq(ledger.currentBlock(), block.number);
    }

    // ---------------------------------------------------------------- supersede

    function test_supersede_versionsAndLinks() public {
        uint256 a = _anchor(alice, bytes32(uint256(1)));
        vm.roll(block.number + 5);
        vm.prank(alice);
        uint256 b = ledger.supersede(a, blk + 3, bytes32(uint256(2)), bytes32(uint256(22)), 1);
        FluvReportLedger.Report memory ra = ledger.getReport(a);
        FluvReportLedger.Report memory rb = ledger.getReport(b);
        assertEq(ra.supersededBy, b);
        assertEq(rb.previous, a);
        assertEq(rb.version, 2);
        assertEq(rb.token, address(token));
        assertEq(ledger.latestOf(address(token), alice), b);
        uint256[] memory ids = ledger.tokenReports(address(token), 0, 10);
        assertEq(ids.length, 2);
        assertEq(ids[1], b);
    }

    function test_supersede_onlyAuthor() public {
        uint256 a = _anchor(alice, bytes32(uint256(1)));
        assertEq(ledger.checkSupersede(bob, a, blk, bytes32(uint256(2)), bytes32(uint256(3)), 1), M.R_NOT_AUTHOR);
        vm.prank(bob);
        vm.expectRevert(abi.encodeWithSelector(FluvReportLedger.Refused.selector, M.R_NOT_AUTHOR));
        ledger.supersede(a, blk, bytes32(uint256(2)), bytes32(uint256(3)), 1);
    }

    function test_supersede_refusesClosedOlderMissing() public {
        uint256 a = _anchor(alice, bytes32(uint256(1)));
        vm.prank(alice);
        ledger.supersede(a, blk, bytes32(uint256(2)), bytes32(uint256(3)), 1);
        assertEq(ledger.checkSupersede(alice, a, blk, bytes32(uint256(4)), bytes32(uint256(3)), 1), M.R_CLOSED);
        uint256 c = _anchor(alice, bytes32(uint256(5)));
        assertEq(ledger.checkSupersede(alice, c, blk - 1, bytes32(uint256(6)), bytes32(uint256(3)), 1), M.R_OLDER_BLOCK);
        assertEq(ledger.checkSupersede(alice, 99, blk, bytes32(uint256(6)), bytes32(uint256(3)), 1), M.R_NO_REPORT);
        assertEq(ledger.checkSupersede(alice, 0, blk, bytes32(uint256(6)), bytes32(uint256(3)), 1), M.R_NO_REPORT);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(FluvReportLedger.Refused.selector, M.R_NO_REPORT));
        ledger.supersede(99, blk, bytes32(uint256(6)), bytes32(uint256(3)), 1);
    }

    function test_supersede_refusesRepeatedDigest() public {
        uint256 a = _anchor(alice, bytes32(uint256(1)));
        assertEq(ledger.checkSupersede(alice, a, blk, bytes32(uint256(1)), bytes32(uint256(3)), 1), M.R_REPEATED);
    }

    // ---------------------------------------------------------------- retract

    function test_retract_marksAndClearsLatest() public {
        uint256 a = _anchor(alice, bytes32(uint256(1)));
        vm.expectEmit(true, true, false, true);
        emit FluvReportLedger.ReportRetracted(a, alice, bytes32("wrong token"));
        vm.prank(alice);
        ledger.retract(a, bytes32("wrong token"));
        assertTrue(ledger.getReport(a).retracted);
        assertEq(ledger.latestOf(address(token), alice), 0);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(FluvReportLedger.Refused.selector, M.R_CLOSED));
        ledger.retract(a, bytes32(0));
        // a retracted report cannot be superseded either
        assertEq(ledger.checkSupersede(alice, a, blk, bytes32(uint256(2)), bytes32(uint256(3)), 1), M.R_CLOSED);
    }

    function test_retract_onlyAuthor() public {
        uint256 a = _anchor(alice, bytes32(uint256(1)));
        vm.prank(bob);
        vm.expectRevert(abi.encodeWithSelector(FluvReportLedger.Refused.selector, M.R_NOT_AUTHOR));
        ledger.retract(a, bytes32(0));
    }

    function test_retract_oldVersionDoesNotTouchLatest() public {
        uint256 a = _anchor(alice, bytes32(uint256(1)));
        vm.prank(alice);
        uint256 b = ledger.supersede(a, blk, bytes32(uint256(2)), bytes32(uint256(3)), 1);
        // a is closed (superseded): cannot be retracted, latest stays b
        vm.prank(alice);
        vm.expectRevert();
        ledger.retract(a, bytes32(0));
        assertEq(ledger.latestOf(address(token), alice), b);
    }

    // ---------------------------------------------------------------- views / no funds

    function test_getReport_zeroAndMissingRevert() public {
        vm.expectRevert(bytes("no report"));
        ledger.getReport(0);
        vm.expectRevert(bytes("no report"));
        ledger.getReport(1);
    }

    function test_tokenReports_paging() public {
        for (uint256 i = 1; i <= 5; ++i) _anchor(alice, bytes32(i));
        assertEq(ledger.tokenReports(address(token), 3, 10).length, 2);
        assertEq(ledger.tokenReports(address(token), 5, 10).length, 0);
        assertEq(ledger.tokenReports(address(token), 0, 2)[1], 2);
    }

    function test_rejectsEther() public {
        vm.deal(alice, 1 ether);
        vm.prank(alice);
        (bool ok,) = address(ledger).call{value: 1 wei}("");
        assertFalse(ok);
        vm.prank(alice);
        (ok,) = address(ledger).call{value: 1 wei}(abi.encodeWithSelector(ledger.anchor.selector, address(token), blk, bytes32(uint256(1)), bytes32(uint256(2)), uint16(1)));
        assertFalse(ok);
        assertEq(address(ledger).balance, 0);
    }

    // ---------------------------------------------------------------- merkle lines

    function _leaves(uint256 n) internal pure returns (bytes32[] memory l) {
        l = new bytes32[](n);
        for (uint256 i = 0; i < n; ++i) l[i] = M.leaf(uint8(1 + (i % 5)), keccak256(abi.encode("k", i)), keccak256(abi.encode("v", i)), keccak256("src"), uint64(1_790_000_000 + i));
    }

    /// Proof for index `idx` built the same way the site builds it.
    function _proof(bytes32[] memory leaves, uint256 idx) internal pure returns (bytes32[] memory proof) {
        bytes32[] memory tmp = new bytes32[](32);
        uint256 len;
        bytes32[] memory level = leaves;
        uint256 n = leaves.length;
        while (n > 1) {
            uint256 sib = idx ^ 1;
            if (sib < n) tmp[len++] = level[sib];
            uint256 m = (n + 1) / 2;
            bytes32[] memory next = new bytes32[](m);
            for (uint256 i = 0; i < n / 2; ++i) next[i] = M.hashPair(level[2 * i], level[2 * i + 1]);
            if (n % 2 == 1) next[m - 1] = level[n - 1];
            level = next;
            n = m;
            idx /= 2;
        }
        proof = new bytes32[](len);
        for (uint256 i = 0; i < len; ++i) proof[i] = tmp[i];
    }

    function test_verifyLine_trueForMember_falseForTampered() public {
        bytes32[] memory l = _leaves(7);
        bytes32 r = h.root(l);
        vm.prank(alice);
        uint256 id = ledger.anchor(address(token), blk, bytes32(uint256(77)), r, 1);
        bytes32[] memory p = _proof(l, 3);
        assertTrue(ledger.verifyLine(id, uint8(1 + 3 % 5), keccak256(abi.encode("k", uint256(3))), keccak256(abi.encode("v", uint256(3))), keccak256("src"), uint64(1_790_000_003), p));
        // changed value, changed time, wrong report id, missing report
        assertFalse(ledger.verifyLine(id, uint8(4), keccak256(abi.encode("k", uint256(3))), keccak256(abi.encode("v", uint256(4))), keccak256("src"), uint64(1_790_000_003), p));
        assertFalse(ledger.verifyLine(id, uint8(4), keccak256(abi.encode("k", uint256(3))), keccak256(abi.encode("v", uint256(3))), keccak256("src"), uint64(1_790_000_004), p));
        assertFalse(ledger.verifyLine(0, uint8(4), keccak256(abi.encode("k", uint256(3))), keccak256(abi.encode("v", uint256(3))), keccak256("src"), uint64(1_790_000_003), p));
        assertFalse(ledger.verifyLine(9, uint8(4), keccak256(abi.encode("k", uint256(3))), keccak256(abi.encode("v", uint256(3))), keccak256("src"), uint64(1_790_000_003), p));
    }

    function test_innerNodeIsNotALeaf() public view {
        bytes32[] memory l = _leaves(4);
        bytes32 r = h.root(l);
        bytes32 inner = M.hashPair(l[0], l[1]);
        bytes32[] memory p = new bytes32[](1);
        p[0] = M.hashPair(l[2], l[3]);
        // The inner node folds to the root as a raw hash, but no line hashes to it: leaf() double-hashes.
        assertTrue(h.verify(p, r, inner));
        assertTrue(M.leaf(1, bytes32(0), bytes32(0), bytes32(0), 0) != inner);
    }

    function test_lineLeaf_matchesLibrary() public view {
        assertEq(ledger.lineLeaf(2, bytes32("a"), bytes32("b"), bytes32("c"), 5), M.leaf(2, bytes32("a"), bytes32("b"), bytes32("c"), 5));
    }

    /// Known vector shared with the TypeScript builder (src/lib/report/merkle.test.ts).
    function test_vector_matchesSite() public pure {
        bytes32 a = M.leaf(1, keccak256("market.liquidityUsd"), keccak256("12345.67"), keccak256("https://api.dexscreener.com"), 1_790_000_000);
        bytes32 b = M.leaf(2, keccak256("contract.owner"), keccak256("0x0000000000000000000000000000000000000000"), keccak256("rpc:eth_call:FluvLens.inspect"), 1_790_000_001);
        bytes32 c = M.leaf(4, keccak256("risk.R2"), keccak256("flag"), keccak256("rpc:eth_getStorageAt"), 1_790_000_002);
        bytes32[] memory l = new bytes32[](3);
        l[0] = a;
        l[1] = b;
        l[2] = c;
        bytes32 r = M.root(l);
        // Printed for the TS test; stable as long as the formula does not change.
        assertEq(r, M.hashPair(M.hashPair(a, b), c));
        assertEq(a, 0x9d9e75a89bd556cae61aacca8205d70eb086604b230e18b5979d298c5d728333);
        assertEq(r, 0xd58b99624639cae6e54198397f45f5a2164cd377f61d41a3a945f2abed0833c3);
    }

    // ---------------------------------------------------------------- fuzz

    function testFuzz_proofRoundTrip(uint8 n, uint8 idxSeed) public view {
        n = uint8(bound(n, 1, 40));
        bytes32[] memory l = _leaves(n);
        uint256 idx = uint256(idxSeed) % n;
        bytes32 r = h.root(l);
        assertTrue(h.verify(_proof(l, idx), r, l[idx]));
    }

    function testFuzz_tamperedLeafFails(uint8 n, uint8 idxSeed, bytes32 other) public view {
        n = uint8(bound(n, 2, 40));
        bytes32[] memory l = _leaves(n);
        uint256 idx = uint256(idxSeed) % n;
        vm.assume(other != l[idx]);
        bytes32 r = h.root(l);
        assertFalse(h.verify(_proof(l, idx), r, keccak256(bytes.concat(other))));
    }

    function testFuzz_checkAnchorAgreesWithAnchor(uint64 b, bytes32 digest, bytes32 root, uint16 schema) public {
        b = uint64(bound(b, 0, block.number + 10));
        uint256 r = ledger.checkAnchor(alice, address(token), b, digest, root, schema);
        vm.prank(alice);
        try ledger.anchor(address(token), b, digest, root, schema) returns (uint256 id) {
            assertEq(r, 0);
            assertEq(ledger.getReport(id).digest, digest);
        } catch (bytes memory err) {
            assertGt(r, 0);
            assertEq(keccak256(err), keccak256(abi.encodeWithSelector(FluvReportLedger.Refused.selector, r)));
        }
    }
}
