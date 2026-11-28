// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// Plain ERC-20 shape with an owner, used as a well-behaved token.
contract FluvPlainToken {
    string public name = "Plain";
    string public symbol = "PLN";
    uint8 public decimals = 18;
    uint256 public totalSupply;
    address public owner;
    bool public paused;
    mapping(address => uint256) public balanceOf;

    constructor(address o, uint256 supply) {
        owner = o;
        totalSupply = supply;
        balanceOf[o] = supply;
    }

    function move(address to, uint256 v) external {
        balanceOf[msg.sender] -= v;
        balanceOf[to] += v;
    }
}

/// Every view reverts.
contract FluvRevertingToken {
    fallback() external {
        revert("nope");
    }
}

/// Burns all gas it gets on any call.
contract FluvGasHogToken {
    fallback() external {
        while (true) {}
    }
}

/// Answers every call with a very large blob.
contract FluvHugeReturnToken {
    fallback() external {
        assembly {
            return(0, 100000)
        }
    }
}

/// owner() returns a word with dirty upper bits (not an address); balanceOf returns 1 byte.
contract FluvWeirdToken {
    fallback() external {
        bytes4 s = msg.sig;
        if (s == 0x8da5cb5b) {
            assembly {
                mstore(0, not(0))
                return(0, 32)
            }
        }
        assembly {
            mstore(0, 0x0100000000000000000000000000000000000000000000000000000000000000)
            return(0, 1)
        }
    }
}

/// Minimal ArbSys stand-in for tests: arbBlockNumber() returns a settable number.
contract FluvArbSysMock {
    uint256 public n;

    function set(uint256 v) external {
        n = v;
    }

    function arbBlockNumber() external view returns (uint256) {
        return n;
    }
}
