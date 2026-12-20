// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import "@openzeppelin/contracts/access/Ownable2Step.sol";
import "@openzeppelin/contracts/access/AccessControl.sol";
import "@openzeppelin/contracts/utils/Pausable.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";

/**
 * @title SecureToken (SEC)
 * @notice Upgraded ERC-20 Token with:
 *         - Ownable2Step (safe 2-step ownership transfer)
 *         - Role-Based Multi-Admin AccessControl (MINTER_ROLE, FREEZER_ROLE, PAUSER_ROLE)
 *         - MAX_SUPPLY cap (10,000,000 SEC)
 *         - Privacy-safe Freeze Reason Codes (1..4)
 *         - Event-driven Frozen Account tracking (no unbounded on-chain array)
 *         - Strict Allowance & TransferFrom freeze enforcement
 *         - Emergency Pause & On-chain AdminActivity Log
 */
contract SecureToken is ERC20, Ownable2Step, AccessControl, Pausable {
    bytes32 public constant MINTER_ROLE = keccak256("MINTER_ROLE");
    bytes32 public constant FREEZER_ROLE = keccak256("FREEZER_ROLE");
    bytes32 public constant PAUSER_ROLE = keccak256("PAUSER_ROLE");

    uint256 public constant MAX_SUPPLY = 10_000_000 * 10 ** 18;
    address public immutable otpAuthority;
    mapping(address => uint256) public otpNonces;

    // Reason codes:
    // 1 = Suspicious Activity
    // 2 = Account Compromised
    // 3 = Security Investigation
    // 4 = Other
    uint8 public constant REASON_SUSPICIOUS_ACTIVITY = 1;
    uint8 public constant REASON_ACCOUNT_COMPROMISED = 2;
    uint8 public constant REASON_SECURITY_INVESTIGATION = 3;
    uint8 public constant REASON_OTHER = 4;

    mapping(address => bool) private _frozenAccounts;
    mapping(address => uint8) private _freezeReasonCodes;
    mapping(address => uint256) private _frozenAt;

    event AccountFrozen(
        address indexed account,
        address indexed admin,
        uint8 reasonCode,
        string reason,
        uint256 timestamp
    );
    event AccountUnfrozen(
        address indexed account,
        address indexed admin,
        uint256 timestamp
    );
    event TokensMinted(
        address indexed to,
        uint256 amount,
        address indexed admin,
        uint256 timestamp
    );
    event TokensBurned(
        address indexed from,
        uint256 amount,
        uint256 timestamp
    );
    event AdminAction(
        address indexed admin,
        string action,
        address indexed target,
        string detail,
        uint256 timestamp
    );

    modifier onlyAdminOrRole(bytes32 role) {
        require(
            msg.sender == owner() || hasRole(role, msg.sender),
            "Access denied: missing required admin role"
        );
        _;
    }

    /**
     * @param initialSupply Initial token supply in whole tokens (scaled by 10**decimals)
     */
    constructor(uint256 initialSupply, address authority)
        ERC20("Secure Token", "SEC")
        Ownable(msg.sender)
    {
        require(authority != address(0), "Missing OTP authority");
        otpAuthority = authority;
        require(initialSupply > 0, "Initial supply must be greater than 0");
        uint256 scaledSupply = initialSupply * 10 ** decimals();
        require(scaledSupply <= MAX_SUPPLY, "Exceeds max supply");

        _grantRole(DEFAULT_ADMIN_ROLE, msg.sender);
        _grantRole(MINTER_ROLE, msg.sender);
        _grantRole(FREEZER_ROLE, msg.sender);
        _grantRole(PAUSER_ROLE, msg.sender);

        _mint(msg.sender, scaledSupply);
    }

    /**
     * @notice Sync DEFAULT_ADMIN_ROLE & operational roles when Ownable2Step completes
     */
    function _transferOwnership(address newOwner) internal override {
        address previousOwner = owner();
        super._transferOwnership(newOwner);
        if (previousOwner != address(0) && previousOwner != newOwner) {
            _revokeRole(DEFAULT_ADMIN_ROLE, previousOwner);
            _revokeRole(MINTER_ROLE, previousOwner);
            _revokeRole(FREEZER_ROLE, previousOwner);
            _revokeRole(PAUSER_ROLE, previousOwner);
        }
        if (newOwner != address(0)) {
            _grantRole(DEFAULT_ADMIN_ROLE, newOwner);
            _grantRole(MINTER_ROLE, newOwner);
            _grantRole(FREEZER_ROLE, newOwner);
            _grantRole(PAUSER_ROLE, newOwner);
            if (previousOwner != address(0) && previousOwner != newOwner) {
                emit AdminAction(
                    newOwner,
                    "OWNERSHIP_TRANSFERRED",
                    newOwner,
                    "2-step ownership transfer completed",
                    block.timestamp
                );
            }
        }
    }

    /**
     * @notice Convert a freeze reason code (1..4) to its standardized public label
     */
    function getReasonLabel(uint8 reasonCode) public pure returns (string memory) {
        if (reasonCode == REASON_SUSPICIOUS_ACTIVITY) return "Suspicious Activity";
        if (reasonCode == REASON_ACCOUNT_COMPROMISED) return "Account Compromised";
        if (reasonCode == REASON_SECURITY_INVESTIGATION) return "Security Investigation";
        if (reasonCode == REASON_OTHER) return "Other";
        return "";
    }

    /**
     * @notice Freeze an account with a standardized reason code (1..4)
     */
    function freezeAccount(address account, uint8 reasonCode)
        external
        onlyAdminOrRole(FREEZER_ROLE)
    {
        require(account != address(0), "Invalid address");
        require(account != owner(), "Cannot freeze owner account");
        require(!_frozenAccounts[account], "Account is already frozen");
        require(
            reasonCode >= REASON_SUSPICIOUS_ACTIVITY && reasonCode <= REASON_OTHER,
            "Invalid freeze reason code (1-4)"
        );

        string memory label = getReasonLabel(reasonCode);

        _frozenAccounts[account] = true;
        _freezeReasonCodes[account] = reasonCode;
        _frozenAt[account] = block.timestamp;

        emit AccountFrozen(account, msg.sender, reasonCode, label, block.timestamp);
        emit AdminAction(msg.sender, "FREEZE", account, label, block.timestamp);
    }

    /**
     * @notice Unfreeze a previously frozen account
     */
    function unfreezeAccount(address account)
        external
        onlyAdminOrRole(FREEZER_ROLE)
    {
        require(account != address(0), "Invalid address");
        require(_frozenAccounts[account], "Account is not frozen");

        _frozenAccounts[account] = false;
        delete _freezeReasonCodes[account];
        delete _frozenAt[account];

        emit AccountUnfrozen(account, msg.sender, block.timestamp);
        emit AdminAction(
            msg.sender,
            "UNFREEZE",
            account,
            "Account unfrozen",
            block.timestamp
        );
    }

    /**
     * @notice Check whether an account is frozen
     */
    function isFrozen(address account) external view returns (bool) {
        return _frozenAccounts[account];
    }

    /**
     * @notice Get the numeric freeze reason code (0 if active, 1..4 if frozen)
     */
    function freezeReasonCode(address account) external view returns (uint8) {
        return _freezeReasonCodes[account];
    }

    /**
     * @notice Get the human-readable freeze reason label (empty string if active)
     */
    function freezeReason(address account)
        external
        view
        returns (string memory)
    {
        return getReasonLabel(_freezeReasonCodes[account]);
    }

    /**
     * @notice Alias for freezeReason() for backward compatibility
     */
    function getFreezeReason(address account)
        external
        view
        returns (string memory)
    {
        return getReasonLabel(_freezeReasonCodes[account]);
    }

    /**
     * @notice Get timestamp when account was frozen (0 if active)
     */
    function frozenAt(address account) external view returns (uint256) {
        return _frozenAt[account];
    }

    /**
     * @notice Mint additional tokens within MAX_SUPPLY cap (amount in wei)
     */
    function mint(address to, uint256 amount)
        external
        onlyAdminOrRole(MINTER_ROLE)
    {
        require(to != address(0), "Cannot mint to zero address");
        require(amount > 0, "Amount must be greater than 0");
        require(totalSupply() + amount <= MAX_SUPPLY, "Exceeds max supply");

        _mint(to, amount);
        emit TokensMinted(to, amount, msg.sender, block.timestamp);
        emit AdminAction(msg.sender, "MINT", to, "Tokens minted", block.timestamp);
    }

    /**
     * @notice Any non-frozen user can burn their own tokens
     */
    function burn(uint256 amount) external {
        require(amount > 0, "Amount must be greater than 0");
        _burn(msg.sender, amount);
        emit TokensBurned(msg.sender, amount, block.timestamp);
    }

    /**
     * @notice Emergency pause all token transfers across the entire system
     */
    function pause() external onlyAdminOrRole(PAUSER_ROLE) {
        _pause();
        emit AdminAction(
            msg.sender,
            "PAUSE",
            address(0),
            "Emergency pause activated",
            block.timestamp
        );
    }

    /**
     * @notice Resume token transfers after emergency pause
     */
    function unpause() external onlyAdminOrRole(PAUSER_ROLE) {
        _unpause();
        emit AdminAction(
            msg.sender,
            "UNPAUSE",
            address(0),
            "Emergency pause deactivated",
            block.timestamp
        );
    }

    /**
     * @notice Block frozen accounts or paused state from creating/modifying allowances
     */
    function approve(address spender, uint256 value)
        public
        override
        returns (bool)
    {
        require(!paused(), "Token transfers are paused");
        require(!_frozenAccounts[msg.sender], "Account is frozen");
        require(!_frozenAccounts[spender], "Spender account is frozen");
        return super.approve(spender, value);
    }

    // No unsigned entry point, even for callers using RPC directly.
    function transfer(address, uint256) public pure override returns (bool) {
        revert("OTP required");
    }

    function transferFrom(address, address, uint256) public pure override returns (bool) {
        revert("OTP required");
    }

    function otpDigest(address operator, address from, address to, uint256 value, uint256 deadline)
        public view returns (bytes32)
    {
        return keccak256(abi.encode(
            block.chainid, address(this), operator, from, to, value, otpNonces[operator], deadline
        ));
    }

    /// The server signs the exact order after OTP verification. No OTP goes on chain.
    function transferWithOtp(
        address from, address to, uint256 value, uint256 deadline, bytes calldata signature
    ) external returns (bool) {
        require(block.timestamp <= deadline, "OTP authorization expired");
        bytes32 digest = otpDigest(msg.sender, from, to, value, deadline);
        bytes32 signedDigest = keccak256(abi.encodePacked("\x19Ethereum Signed Message:\n32", digest));
        require(ECDSA.recover(signedDigest, signature) == otpAuthority, "Invalid OTP authorization");
        otpNonces[msg.sender]++;
        if (from == msg.sender) return super.transfer(to, value);
        require(!_frozenAccounts[msg.sender], "Spender account is frozen");
        return super.transferFrom(from, to, value);
    }

    /**
     * @notice Core ERC-20 transfer hook (OpenZeppelin v5) enforcing global pause
     *         and account freeze checks for transfer, transferFrom, mint, and burn.
     */
    function _update(address from, address to, uint256 value)
        internal
        override
    {
        require(!paused(), "Token transfers are paused");
        if (from != address(0)) {
            require(!_frozenAccounts[from], "Sender account is frozen");
        }
        if (to != address(0)) {
            require(!_frozenAccounts[to], "Recipient account is frozen");
        }
        super._update(from, to, value);
    }
}
