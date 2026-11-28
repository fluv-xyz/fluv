// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {FluvEvidenceMath as M} from "./FluvEvidenceMath.sol";

/// @title FluvReportLedger
/// @notice Public record of Fluv evidence reports. Anyone may anchor the digest of a token report (the token, the block
///         the report read, the report digest and the Merkle root of its source lines). The author may publish a newer
///         version that supersedes it, or retract it with a reason hash. Anyone can check that one line (value + source
///         + check time) belongs to an anchored report with verifyLine.
/// @dev Holds no funds (no payable function, no receive), has no owner, no admin, no fee, no upgrade path. An anchored
///      report says "this author published this digest for this block"; it is not a judgement of the token by anyone.
///      Reverting calls leave no log, so checkAnchor / checkSupersede return the same reasons as a bitmask beforehand.
contract FluvReportLedger {
    /// @notice A report may read a block at most this many blocks behind the current one when it is anchored
    ///         (Robinhood Chain averaged ~0.1 s per block over 100,000 blocks on 28 Nov 2026, so this is roughly 3.5 days).
    uint256 public constant MAX_LAG = 3_000_000;
    address internal constant ARB_SYS = address(0x64);

    struct Report {
        address token;
        address author;
        uint64 dataBlock;
        uint40 anchoredAt;
        uint32 version;
        uint16 schema;
        bool retracted;
        bytes32 digest;
        bytes32 sourcesRoot;
        uint256 previous; // id this report supersedes (0 = first version)
        uint256 supersededBy; // id of the newer version (0 = current)
    }

    /// @dev Report ids start at 1; 0 means "none".
    Report[] internal _reports;
    mapping(address author => mapping(bytes32 digest => bool)) public anchoredDigest;
    mapping(address token => uint256[]) internal _byToken;
    mapping(address token => mapping(address author => uint256)) public latestOf;

    event ReportAnchored(
        uint256 indexed id,
        address indexed token,
        address indexed author,
        bytes32 digest,
        bytes32 sourcesRoot,
        uint64 dataBlock,
        uint32 version,
        uint16 schema,
        uint256 previous
    );
    event ReportSuperseded(uint256 indexed id, uint256 indexed byId);
    event ReportRetracted(uint256 indexed id, address indexed author, bytes32 reasonHash);

    error Refused(uint256 reasons);

    constructor() {
        _reports.push(); // id 0 stays empty
    }

    // ------------------------------------------------------------------ writes

    /// @notice Anchor the first version of a report.
    function anchor(address token, uint64 dataBlock, bytes32 digest, bytes32 sourcesRoot, uint16 schema) external returns (uint256 id) {
        uint256 r = checkAnchor(msg.sender, token, dataBlock, digest, sourcesRoot, schema);
        if (r != 0) revert Refused(r);
        id = _store(token, dataBlock, digest, sourcesRoot, schema, 1, 0);
        latestOf[token][msg.sender] = id;
    }

    /// @notice Publish a newer version of your own report; the old one is marked superseded.
    function supersede(uint256 previousId, uint64 dataBlock, bytes32 digest, bytes32 sourcesRoot, uint16 schema) external returns (uint256 id) {
        uint256 r = checkSupersede(msg.sender, previousId, dataBlock, digest, sourcesRoot, schema);
        if (r != 0) revert Refused(r);
        Report storage prev = _reports[previousId];
        address token = prev.token;
        id = _store(token, dataBlock, digest, sourcesRoot, schema, prev.version + 1, previousId);
        prev.supersededBy = id;
        latestOf[token][msg.sender] = id;
        emit ReportSuperseded(previousId, id);
    }

    /// @notice Retract your own current report (e.g. it read the wrong token). It stays readable, marked retracted.
    function retract(uint256 id, bytes32 reasonHash) external {
        uint256 r = _ownable(msg.sender, id);
        if (r != 0) revert Refused(r);
        Report storage rep = _reports[id];
        rep.retracted = true;
        if (latestOf[rep.token][msg.sender] == id) latestOf[rep.token][msg.sender] = 0;
        emit ReportRetracted(id, msg.sender, reasonHash);
    }

    // ------------------------------------------------------------------ views

    /// @notice Reasons `author` could not anchor this report now (0 = it would succeed).
    function checkAnchor(address author, address token, uint64 dataBlock, bytes32 digest, bytes32 sourcesRoot, uint16 schema) public view returns (uint256 r) {
        r = _content(token, dataBlock, digest, sourcesRoot, schema);
        if (anchoredDigest[author][digest] && digest != bytes32(0)) r |= M.R_REPEATED;
    }

    /// @notice Reasons `author` could not supersede `previousId` with this version now (0 = it would succeed).
    function checkSupersede(address author, uint256 previousId, uint64 dataBlock, bytes32 digest, bytes32 sourcesRoot, uint16 schema)
        public
        view
        returns (uint256 r)
    {
        r = _ownable(author, previousId);
        if (r & M.R_NO_REPORT != 0) return r;
        Report storage prev = _reports[previousId];
        r |= _content(prev.token, dataBlock, digest, sourcesRoot, schema);
        if (dataBlock < prev.dataBlock) r |= M.R_OLDER_BLOCK;
        if (anchoredDigest[author][digest] && digest != bytes32(0)) r |= M.R_REPEATED;
    }

    function reportCount() external view returns (uint256) {
        return _reports.length - 1;
    }

    function getReport(uint256 id) external view returns (Report memory) {
        require(id != 0 && id < _reports.length, "no report");
        return _reports[id];
    }

    function tokenReportCount(address token) external view returns (uint256) {
        return _byToken[token].length;
    }

    /// @notice Report ids for `token`, oldest first, paged.
    function tokenReports(address token, uint256 offset, uint256 limit) external view returns (uint256[] memory ids) {
        uint256[] storage all = _byToken[token];
        if (offset >= all.length) return new uint256[](0);
        uint256 end = offset + limit > all.length ? all.length : offset + limit;
        ids = new uint256[](end - offset);
        for (uint256 i = offset; i < end; ++i) ids[i - offset] = all[i];
    }

    /// @notice True when the line (section, key, value, source, checkedAt) is part of report `id`.
    function verifyLine(uint256 id, uint8 section, bytes32 key, bytes32 value, bytes32 source, uint64 checkedAt, bytes32[] calldata proof)
        external
        view
        returns (bool)
    {
        if (id == 0 || id >= _reports.length) return false;
        return M.verify(proof, _reports[id].sourcesRoot, M.leaf(section, key, value, source, checkedAt));
    }

    /// @notice The leaf formula, exposed so anyone can reproduce it.
    function lineLeaf(uint8 section, bytes32 key, bytes32 value, bytes32 source, uint64 checkedAt) external pure returns (bytes32) {
        return M.leaf(section, key, value, source, checkedAt);
    }

    /// @notice L2 block number (ArbSys) when available, else block.number.
    function currentBlock() public view returns (uint256) {
        (bool ok, bytes memory ret) = ARB_SYS.staticcall{gas: 20_000}(abi.encodeWithSelector(0xa3b1b31d));
        if (ok && ret.length == 32) return abi.decode(ret, (uint256));
        return block.number;
    }

    // ------------------------------------------------------------------ internal

    function _content(address token, uint64 dataBlock, bytes32 digest, bytes32 sourcesRoot, uint16 schema) internal view returns (uint256 r) {
        if (token == address(0)) r |= M.R_ZERO_TOKEN;
        else if (token.code.length == 0) r |= M.R_TOKEN_NO_CODE;
        if (digest == bytes32(0)) r |= M.R_ZERO_DIGEST;
        if (sourcesRoot == bytes32(0)) r |= M.R_ZERO_ROOT;
        if (schema == 0) r |= M.R_BAD_SCHEMA;
        uint256 now_ = currentBlock();
        if (dataBlock > now_) r |= M.R_FUTURE_BLOCK;
        else if (now_ - dataBlock > MAX_LAG) r |= M.R_STALE_BLOCK;
    }

    function _ownable(address author, uint256 id) internal view returns (uint256 r) {
        if (id == 0 || id >= _reports.length) return M.R_NO_REPORT;
        Report storage rep = _reports[id];
        if (rep.author != author) r |= M.R_NOT_AUTHOR;
        if (rep.retracted || rep.supersededBy != 0) r |= M.R_CLOSED;
    }

    function _store(address token, uint64 dataBlock, bytes32 digest, bytes32 sourcesRoot, uint16 schema, uint32 version, uint256 previous)
        internal
        returns (uint256 id)
    {
        id = _reports.length;
        _reports.push(
            Report({
                token: token,
                author: msg.sender,
                dataBlock: dataBlock,
                anchoredAt: uint40(block.timestamp),
                version: version,
                schema: schema,
                retracted: false,
                digest: digest,
                sourcesRoot: sourcesRoot,
                previous: previous,
                supersededBy: 0
            })
        );
        anchoredDigest[msg.sender][digest] = true;
        _byToken[token].push(id);
        emit ReportAnchored(id, token, msg.sender, digest, sourcesRoot, dataBlock, version, schema, previous);
    }
}
