// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// @title FluvLens
/// @notice Read-only lens: returns many facts about one token in a single eth_call, all read at the same block, so a
///         Fluv report never mixes answers from different blocks. Holds nothing, writes nothing, has no owner.
/// @dev Every probe is a staticcall with a gas cap and a capped return size, so a hostile token can neither revert the
///      whole call nor make it return a huge blob. A probe that fails is reported as ok=false, never guessed.
///      Storage slots of OTHER contracts (EIP-1967) cannot be read from inside the EVM; the site reads them with
///      eth_getStorageAt at the same block number this lens reports.
contract FluvLens {
    /// @notice ArbSys precompile on Arbitrum-style chains (Robinhood Chain): arbBlockNumber() is the L2 block.
    address internal constant ARB_SYS = address(0x64);
    uint256 public constant PROBE_GAS = 60_000;
    uint256 public constant MAX_RETURN = 256;
    uint256 public constant MAX_HOLDERS = 40;
    uint256 public constant MAX_EXTRA = 16;

    struct Probe {
        bool ok;
        bytes data;
    }

    struct Facts {
        address token;
        uint256 chainId;
        uint256 blockNumber; // L2 block where available, else block.number
        uint256 timestamp;
        uint256 codeSize;
        bytes32 codeHash;
        Probe name;
        Probe symbol;
        Probe decimals;
        Probe totalSupply;
        Probe owner; // owner()
        Probe getOwner; // getOwner()
        Probe admin; // admin()
        Probe paused; // paused()
        Probe implementation; // implementation()
        uint256 ownerBalance; // balanceOf(owner()) when owner() returned a non-zero address, else 0
        uint256 ownerCodeSize; // code size of that owner (0 = plain wallet or none)
    }

    struct Holding {
        address holder;
        bool ok;
        uint256 balance;
        uint256 codeSize;
    }

    error TooManyHolders();
    error TooManyProbes();

    /// @notice Core facts about `token` plus balanceOf for each address in `holders`.
    function inspect(address token, address[] calldata holders) external view returns (Facts memory f, Holding[] memory h) {
        if (holders.length > MAX_HOLDERS) revert TooManyHolders();
        f.token = token;
        f.chainId = block.chainid;
        f.blockNumber = currentBlock();
        f.timestamp = block.timestamp;
        f.codeSize = token.code.length;
        f.codeHash = token.codehash;
        if (f.codeSize > 0) {
            f.name = _probe(token, abi.encodeWithSelector(0x06fdde03));
            f.symbol = _probe(token, abi.encodeWithSelector(0x95d89b41));
            f.decimals = _probe(token, abi.encodeWithSelector(0x313ce567));
            f.totalSupply = _probe(token, abi.encodeWithSelector(0x18160ddd));
            f.owner = _probe(token, abi.encodeWithSelector(0x8da5cb5b));
            f.getOwner = _probe(token, abi.encodeWithSelector(0x893d20e8));
            f.admin = _probe(token, abi.encodeWithSelector(0xf851a440));
            f.paused = _probe(token, abi.encodeWithSelector(0x5c975abb));
            f.implementation = _probe(token, abi.encodeWithSelector(0x5c60da1b));
            address o = _word(f.owner);
            if (o != address(0)) {
                (bool ok, uint256 bal) = _balance(token, o);
                if (ok) f.ownerBalance = bal;
                f.ownerCodeSize = o.code.length;
            }
        }
        h = new Holding[](holders.length);
        for (uint256 i = 0; i < holders.length; ++i) {
            h[i].holder = holders[i];
            h[i].codeSize = holders[i].code.length;
            if (f.codeSize > 0) (h[i].ok, h[i].balance) = _balance(token, holders[i]);
        }
    }

    /// @notice Extra no-argument view calls (e.g. a token's own fee or limit getters), each capped like the core probes.
    function probeMany(address token, bytes4[] calldata selectors) external view returns (Probe[] memory out) {
        if (selectors.length > MAX_EXTRA) revert TooManyProbes();
        out = new Probe[](selectors.length);
        if (token.code.length == 0) return out;
        for (uint256 i = 0; i < selectors.length; ++i) out[i] = _probe(token, abi.encodeWithSelector(selectors[i]));
    }

    /// @notice L2 block number from ArbSys when the precompile answers, else block.number (on Robinhood Chain
    ///         block.number is the parent-chain number, so ArbSys is the one the site compares with).
    function currentBlock() public view returns (uint256) {
        (bool ok, bytes memory r) = ARB_SYS.staticcall{gas: 20_000}(abi.encodeWithSelector(0xa3b1b31d));
        if (ok && r.length == 32) return abi.decode(r, (uint256));
        return block.number;
    }

    function _probe(address target, bytes memory data) internal view returns (Probe memory p) {
        bool ok;
        uint256 size;
        bytes memory out = new bytes(MAX_RETURN);
        assembly ("memory-safe") {
            ok := staticcall(PROBE_GAS, target, add(data, 0x20), mload(data), 0, 0)
            size := returndatasize()
            if gt(size, MAX_RETURN) { size := MAX_RETURN }
            returndatacopy(add(out, 0x20), 0, size)
            mstore(out, size)
        }
        p.ok = ok && size > 0;
        p.data = p.ok ? out : new bytes(0);
    }

    function _balance(address token, address who) internal view returns (bool, uint256) {
        Probe memory p = _probe(token, abi.encodeWithSelector(0x70a08231, who));
        if (!p.ok || p.data.length < 32) return (false, 0);
        return (true, abi.decode(p.data, (uint256)));
    }

    /// @dev First return word read as an address, only when its upper 12 bytes are zero (a real address answer).
    function _word(Probe memory p) internal pure returns (address a) {
        if (!p.ok || p.data.length < 32) return address(0);
        uint256 w = abi.decode(p.data, (uint256));
        if (w >> 160 != 0) return address(0);
        a = address(uint160(w));
    }
}
