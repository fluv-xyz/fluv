// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {FluvLens} from "../src/FluvLens.sol";
import {FluvReportLedger} from "../src/FluvReportLedger.sol";

/// Runs against a Robinhood Chain fork:
///   forge test --match-contract Fork --fork-url <RH RPC> --evm-version cancun
/// Skipped (passes trivially) when the chain is not 4663.
contract FluvForkTest is Test {
    address constant USDG = 0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168;
    address constant WETH = 0x0Bd7D308f8E1639FAb988df18A8011f41EAcAD73;
    address constant BEACON = 0xe10b6f6B275de231345c20D14Ab812db62151b00;
    bytes32 constant BEACON_SLOT = 0xa3f0ad74e5423aebfd80d3ef4346578335a9a72aeaee59ff6cb3582b35133d50;
    /// NVIDIA stock token (vetted list in src/data/stock-tokens.json).
    address constant NVDA = 0xd0601CE157Db5bdC3162BbaC2a2C8aF5320D9EEC;

    FluvLens lens;
    FluvReportLedger ledger;

    modifier onRH() {
        if (block.chainid != 4663) return;
        _;
    }

    function setUp() public {
        lens = new FluvLens();
        ledger = new FluvReportLedger();
    }

    function test_fork_lensReadsUSDG() public onRH {
        address[] memory h = new address[](1);
        h[0] = USDG;
        (FluvLens.Facts memory f, FluvLens.Holding[] memory hs) = lens.inspect(USDG, h);
        assertGt(f.codeSize, 0);
        assertEq(abi.decode(f.symbol.data, (string)), "USDG");
        assertEq(abi.decode(f.decimals.data, (uint8)), 6);
        assertGt(abi.decode(f.totalSupply.data, (uint256)), 0);
        assertTrue(hs[0].ok);
    }

    function test_fork_lensReadsWETH() public onRH {
        (FluvLens.Facts memory f,) = lens.inspect(WETH, new address[](0));
        assertEq(abi.decode(f.decimals.data, (uint8)), 18);
        assertGt(abi.decode(f.totalSupply.data, (uint256)), 0);
        assertFalse(f.owner.ok);
    }

    function test_fork_stockTokenBeaconSlot() public onRH {
        if (NVDA.code.length == 0) return; // address list drift: nothing to check
        assertEq(address(uint160(uint256(vm.load(NVDA, BEACON_SLOT)))), BEACON);
        (FluvLens.Facts memory f,) = lens.inspect(NVDA, new address[](0));
        assertTrue(f.paused.ok);
    }

    function test_fork_anchorAgainstRealToken() public onRH {
        uint64 b = uint64(ledger.currentBlock() - 1);
        uint256 id = ledger.anchor(USDG, b, keccak256("usdg report"), keccak256("root"), 1);
        assertEq(id, 1);
        assertEq(ledger.getReport(id).token, USDG);
    }
}
