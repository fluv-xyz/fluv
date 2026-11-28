// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {FluvReportLedger} from "../src/FluvReportLedger.sol";
import {FluvPlainToken} from "./FluvMocks.sol";

contract FluvLedgerHandler is Test {
    FluvReportLedger public ledger;
    address[] public tokens;
    address[3] public authors = [address(0xA1), address(0xB2), address(0xC3)];
    uint256 public anchors;
    uint256 public supersedes;

    constructor(FluvReportLedger l) {
        ledger = l;
        tokens.push(address(new FluvPlainToken(address(1), 1)));
        tokens.push(address(new FluvPlainToken(address(2), 1)));
    }

    function anchor(uint256 a, uint256 t, bytes32 digest, uint64 lag) external {
        address who = authors[a % 3];
        uint64 b = uint64(block.number - bound(lag, 0, 100));
        vm.prank(who);
        try ledger.anchor(tokens[t % 2], b, digest, keccak256(abi.encode(digest)), 1) {
            anchors++;
        } catch {}
    }

    function supersede(uint256 a, uint256 idSeed, bytes32 digest) external {
        uint256 n = ledger.reportCount();
        if (n == 0) return;
        uint256 id = 1 + (idSeed % n);
        address who = authors[a % 3];
        FluvReportLedger.Report memory r = ledger.getReport(id);
        vm.prank(who);
        try ledger.supersede(id, r.dataBlock, digest, keccak256(abi.encode(digest)), 1) {
            supersedes++;
        } catch {}
    }

    function retract(uint256 a, uint256 idSeed) external {
        uint256 n = ledger.reportCount();
        if (n == 0) return;
        vm.prank(authors[a % 3]);
        try ledger.retract(1 + (idSeed % n), bytes32("r")) {} catch {}
    }

    function roll(uint8 k) external {
        vm.roll(block.number + k);
    }

    function tokenAt(uint256 i) external view returns (address) {
        return tokens[i];
    }
}

contract FluvReportLedgerInvariant is Test {
    FluvReportLedger ledger;
    FluvLedgerHandler handler;

    function setUp() public {
        vm.roll(10_000);
        ledger = new FluvReportLedger();
        handler = new FluvLedgerHandler(ledger);
        targetContract(address(handler));
    }

    /// Every stored report came from a successful anchor or supersede.
    function invariant_countMatches() public view {
        assertEq(ledger.reportCount(), handler.anchors() + handler.supersedes());
    }

    /// A version chain is consistent: previous/supersededBy point at each other, same token and author, version + 1.
    function invariant_chainsConsistent() public view {
        uint256 n = ledger.reportCount();
        for (uint256 id = 1; id <= n; ++id) {
            FluvReportLedger.Report memory r = ledger.getReport(id);
            if (r.previous != 0) {
                FluvReportLedger.Report memory p = ledger.getReport(r.previous);
                assertEq(p.supersededBy, id);
                assertEq(p.token, r.token);
                assertEq(p.author, r.author);
                assertEq(r.version, p.version + 1);
                assertLe(p.dataBlock, r.dataBlock);
            } else {
                assertEq(r.version, 1);
            }
            if (r.supersededBy != 0) assertGt(r.supersededBy, id);
            assertTrue(r.digest != bytes32(0));
        }
    }

    /// latestOf always points at an open report of that author and token (or 0).
    function invariant_latestIsOpen() public view {
        for (uint256 t = 0; t < 2; ++t) {
            address token = handler.tokenAt(t);
            for (uint256 a = 0; a < 3; ++a) {
                address who = handler.authors(a);
                uint256 id = ledger.latestOf(token, who);
                if (id == 0) continue;
                FluvReportLedger.Report memory r = ledger.getReport(id);
                assertEq(r.author, who);
                assertEq(r.token, token);
                assertFalse(r.retracted);
                assertEq(r.supersededBy, 0);
            }
        }
    }

    /// The ledger never holds ether.
    function invariant_noFunds() public view {
        assertEq(address(ledger).balance, 0);
    }

    /// Per-token lists add up to the total.
    function invariant_tokenListsAddUp() public view {
        assertEq(ledger.tokenReportCount(handler.tokenAt(0)) + ledger.tokenReportCount(handler.tokenAt(1)), ledger.reportCount());
    }
}
