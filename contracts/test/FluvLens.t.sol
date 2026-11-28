// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {FluvLens} from "../src/FluvLens.sol";
import {FluvPlainToken, FluvRevertingToken, FluvGasHogToken, FluvHugeReturnToken, FluvWeirdToken, FluvArbSysMock} from "./FluvMocks.sol";

contract FluvLensTest is Test {
    FluvLens lens;
    FluvPlainToken token;
    address alice = address(0xA11CE);
    address bob = address(0xB0B);

    function setUp() public {
        lens = new FluvLens();
        token = new FluvPlainToken(alice, 1_000e18);
        vm.prank(alice);
        token.move(bob, 250e18);
    }

    function _holders(address a, address b) internal pure returns (address[] memory h) {
        h = new address[](2);
        h[0] = a;
        h[1] = b;
    }

    function test_inspect_plainToken() public view {
        (FluvLens.Facts memory f, FluvLens.Holding[] memory h) = lens.inspect(address(token), _holders(bob, address(lens)));
        assertEq(f.token, address(token));
        assertEq(f.chainId, block.chainid);
        assertGt(f.codeSize, 0);
        assertEq(f.codeHash, address(token).codehash);
        assertTrue(f.name.ok);
        assertEq(abi.decode(f.name.data, (string)), "Plain");
        assertEq(abi.decode(f.symbol.data, (string)), "PLN");
        assertEq(abi.decode(f.decimals.data, (uint8)), 18);
        assertEq(abi.decode(f.totalSupply.data, (uint256)), 1_000e18);
        assertEq(abi.decode(f.owner.data, (address)), alice);
        assertFalse(f.getOwner.ok);
        assertFalse(f.admin.ok);
        assertTrue(f.paused.ok);
        assertFalse(abi.decode(f.paused.data, (bool)));
        assertFalse(f.implementation.ok);
        assertEq(f.ownerBalance, 750e18);
        assertEq(f.ownerCodeSize, 0);
        assertEq(h.length, 2);
        assertEq(h[0].holder, bob);
        assertTrue(h[0].ok);
        assertEq(h[0].balance, 250e18);
        assertEq(h[1].codeSize, address(lens).code.length);
    }

    function test_inspect_eoaHasNoProbes() public view {
        (FluvLens.Facts memory f, FluvLens.Holding[] memory h) = lens.inspect(bob, _holders(alice, bob));
        assertEq(f.codeSize, 0);
        assertFalse(f.name.ok);
        assertFalse(f.totalSupply.ok);
        assertFalse(h[0].ok);
        assertEq(h[0].balance, 0);
    }

    function test_inspect_revertingTokenDoesNotRevertLens() public {
        FluvRevertingToken t = new FluvRevertingToken();
        (FluvLens.Facts memory f, FluvLens.Holding[] memory h) = lens.inspect(address(t), _holders(alice, bob));
        assertGt(f.codeSize, 0);
        assertFalse(f.name.ok);
        assertFalse(f.owner.ok);
        assertFalse(h[0].ok);
    }

    function test_inspect_gasHogIsCapped() public {
        FluvGasHogToken t = new FluvGasHogToken();
        uint256 g = gasleft();
        (FluvLens.Facts memory f,) = lens.inspect(address(t), _holders(alice, bob));
        uint256 used = g - gasleft();
        assertFalse(f.symbol.ok);
        // 9 core probes + 2 balances, each capped at PROBE_GAS
        assertLt(used, 12 * lens.PROBE_GAS() + 200_000);
    }

    function test_inspect_hugeReturnIsTruncated() public {
        FluvHugeReturnToken t = new FluvHugeReturnToken();
        (FluvLens.Facts memory f,) = lens.inspect(address(t), new address[](0));
        assertTrue(f.name.ok);
        assertEq(f.name.data.length, lens.MAX_RETURN());
    }

    function test_inspect_dirtyOwnerWordIsNotAnAddress() public {
        FluvWeirdToken t = new FluvWeirdToken();
        (FluvLens.Facts memory f, FluvLens.Holding[] memory h) = lens.inspect(address(t), _holders(alice, bob));
        assertTrue(f.owner.ok); // the raw answer is kept for the report
        assertEq(f.ownerBalance, 0); // but no owner balance is read for it
        assertFalse(h[0].ok); // 1-byte balanceOf answer is refused
    }

    function test_inspect_tooManyHolders() public {
        address[] memory many = new address[](41);
        vm.expectRevert(FluvLens.TooManyHolders.selector);
        lens.inspect(address(token), many);
    }

    function test_probeMany() public {
        bytes4[] memory s = new bytes4[](3);
        s[0] = 0x95d89b41; // symbol
        s[1] = 0x12345678; // missing
        s[2] = 0x8da5cb5b; // owner
        FluvLens.Probe[] memory p = lens.probeMany(address(token), s);
        assertTrue(p[0].ok);
        assertFalse(p[1].ok);
        assertEq(abi.decode(p[2].data, (address)), alice);
        bytes4[] memory tooMany = new bytes4[](17);
        vm.expectRevert(FluvLens.TooManyProbes.selector);
        lens.probeMany(address(token), tooMany);
        FluvLens.Probe[] memory none = lens.probeMany(bob, s);
        assertFalse(none[0].ok);
    }

    function test_currentBlock_arbSysAndFallback() public {
        assertEq(lens.currentBlock(), block.number);
        FluvArbSysMock m = new FluvArbSysMock();
        vm.etch(address(0x64), address(m).code);
        FluvArbSysMock(address(0x64)).set(123_456_789);
        assertEq(lens.currentBlock(), 123_456_789);
    }

    function test_lensHasNoState() public view {
        // No storage writes are possible: every external function is view. The runtime holds no SSTORE opcode.
        bytes memory code = address(lens).code;
        for (uint256 i = 0; i < code.length; ++i) {
            uint8 op = uint8(code[i]);
            if (op >= 0x60 && op <= 0x7f) {
                i += op - 0x5f; // skip PUSH data
                continue;
            }
            assertTrue(op != 0x55, "SSTORE in lens");
        }
    }

    function testFuzz_balancesMatch(uint96 x, address who) public {
        vm.assume(who != alice && who != bob && who != address(0));
        vm.prank(alice);
        token.move(who, uint256(x) % 750e18);
        address[] memory h1 = new address[](1);
        h1[0] = who;
        (, FluvLens.Holding[] memory h) = lens.inspect(address(token), h1);
        assertEq(h[0].balance, token.balanceOf(who));
    }
}
