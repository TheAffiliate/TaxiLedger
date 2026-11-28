// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title TaxiLedger
/// @notice On-chain contribution ledger for a single taxi association (one deploy per association).
/// @dev Records what an administrator logs; does not custody or settle funds. Append-only with
///      explicit reversal and correction — originals are never deleted.
contract TaxiLedger {
    // -------------------------------------------------------------------------
    // Types
    // -------------------------------------------------------------------------

    enum ContributionType {
        Monthly,
        Membership,
        Maintenance,
        Other
    }

    enum ContributionStatus {
        Active,
        Reversed
    }

    enum RecordKind {
        Contribution,
        Reversal,
        Correction
    }

    struct Member {
        bytes32 memberRef;
        address wallet;
        uint64 registeredAt;
        bool active;
        bool exists;
    }

    struct Contribution {
        uint256 id;
        bytes32 memberRef;
        uint256 amountCents;
        ContributionType contribType;
        uint64 recordedAt;
        address recordedBy;
        bytes32 noteHash;
        ContributionStatus status;
        RecordKind kind;
        /// @dev For Reversal: original contribution id. For Correction: reversed contribution id.
        uint256 relatedId;
        uint8 reasonCode;
    }

    // -------------------------------------------------------------------------
    // Immutable association context
    // -------------------------------------------------------------------------

    /// @notice Hash of the association display name (keccak256(bytes(name))); name not stored on-chain.
    bytes32 public immutable associationNameHash;

    /// @notice Association administrator; may record entries and manage members.
    address public admin;

    uint64 public immutable associationRegisteredAt;

    // -------------------------------------------------------------------------
    // Storage
    // -------------------------------------------------------------------------

    mapping(bytes32 => Member) public members;
    mapping(uint256 => Contribution) public contributions;
    mapping(uint256 => bool) public contributionWasReversed;
    /// @dev Prevents double correction on the same reversed contribution.
    mapping(uint256 => bool) public correctionRecordedFor;

    mapping(bytes32 => uint256[]) private _memberContributionIds;
    /// @dev One wallet per member in MVP; cleared on wallet change.
    mapping(address => bytes32) public walletToMemberRef;

    uint256 public nextContributionId = 1;
    uint256 public memberCount;
    uint256 public totalActiveCents;
    mapping(bytes32 => uint256) public memberTotalActiveCents;

    // -------------------------------------------------------------------------
    // Events
    // -------------------------------------------------------------------------

    event AssociationInitialized(bytes32 indexed nameHash, address indexed admin, uint64 registeredAt);

    event AdminTransferred(address indexed previousAdmin, address indexed newAdmin);

    event MemberRegistered(bytes32 indexed memberRef, address wallet, uint64 registeredAt);

    event MemberWalletUpdated(bytes32 indexed memberRef, address indexed wallet);

    event MemberDeactivated(bytes32 indexed memberRef);

    event ContributionRecorded(
        uint256 indexed id,
        bytes32 indexed memberRef,
        uint256 amountCents,
        ContributionType contribType,
        RecordKind kind,
        ContributionStatus status,
        uint256 relatedId,
        uint8 reasonCode,
        bytes32 noteHash,
        address indexed recordedBy,
        uint64 recordedAt
    );

    event ContributionReversed(uint256 indexed reversalId, uint256 indexed originalId, uint8 reasonCode, address indexed admin);

    event ContributionAcknowledged(uint256 indexed id, bytes32 indexed memberRef, address indexed wallet);

    // -------------------------------------------------------------------------
    // Errors
    // -------------------------------------------------------------------------

    error OnlyAdmin();
    error ZeroAddress();
    error EmptyMemberRef();
    error MemberAlreadyExists();
    error UnknownMember();
    error InactiveMember();
    error ZeroAmount();
    error ContributionNotFound();
    error InvalidContributionKind();
    error ContributionNotActive();
    error AlreadyReversed();
    error MustReverseFirst();
    error MemberRefMismatch();
    error CorrectionAlreadyRecorded();
    error NotMemberWallet();
    error InvalidAcknowledgementTarget();
    error PaginationOutOfBounds();
    error WalletAlreadyLinked();
    error NoMemberForWallet();

    // -------------------------------------------------------------------------
    // Modifiers
    // -------------------------------------------------------------------------

    modifier onlyAdmin() {
        if (msg.sender != admin) revert OnlyAdmin();
        _;
    }

    // -------------------------------------------------------------------------
    // Constructor
    // -------------------------------------------------------------------------

    /// @param nameHash keccak256(bytes(associationName)) — no plain-text name on-chain.
    /// @param admin_ Initial administrator wallet (association treasurer).
    constructor(bytes32 nameHash, address admin_) {
        if (admin_ == address(0)) revert ZeroAddress();
        associationNameHash = nameHash;
        admin = admin_;
        associationRegisteredAt = uint64(block.timestamp);
        emit AssociationInitialized(nameHash, admin_, associationRegisteredAt);
    }

    // -------------------------------------------------------------------------
    // Admin — membership
    // -------------------------------------------------------------------------

    /// @notice Register a member by opaque reference. Wallet may be zero until linked.
    /// @param memberRef Opaque id (e.g. keccak256(bytes("JHB-001"))).
    /// @param wallet Member wallet for portal access and acknowledgements; use address(0) if unknown.
    function registerMember(bytes32 memberRef, address wallet) external onlyAdmin {
        if (memberRef == bytes32(0)) revert EmptyMemberRef();
        if (members[memberRef].exists) revert MemberAlreadyExists();

        members[memberRef] = Member({
            memberRef: memberRef,
            wallet: wallet,
            registeredAt: uint64(block.timestamp),
            active: true,
            exists: true
        });

        unchecked {
            ++memberCount;
        }

        if (wallet != address(0)) {
            _linkWallet(memberRef, wallet);
        }

        emit MemberRegistered(memberRef, wallet, uint64(block.timestamp));
    }

    function setMemberWallet(bytes32 memberRef, address wallet) external onlyAdmin {
        if (!members[memberRef].exists) revert UnknownMember();
        _unlinkWallet(members[memberRef].wallet);
        if (wallet != address(0)) {
            _linkWallet(memberRef, wallet);
        }
        members[memberRef].wallet = wallet;
        emit MemberWalletUpdated(memberRef, wallet);
    }

    function deactivateMember(bytes32 memberRef) external onlyAdmin {
        if (!members[memberRef].exists) revert UnknownMember();
        members[memberRef].active = false;
        emit MemberDeactivated(memberRef);
    }

    /// @notice Transfer admin role (e.g. new treasurer). Deliberately simple for MVP; use multisig in production.
    function transferAdmin(address newAdmin) external onlyAdmin {
        if (newAdmin == address(0)) revert ZeroAddress();
        address previous = admin;
        admin = newAdmin;
        emit AdminTransferred(previous, newAdmin);
    }

    // -------------------------------------------------------------------------
    // Admin — contributions
    // -------------------------------------------------------------------------

    /// @param amountCents Whole South African cents (ZAR × 100); no floating point.
    function recordContribution(
        bytes32 memberRef,
        uint256 amountCents,
        ContributionType contribType,
        bytes32 noteHash
    ) external onlyAdmin returns (uint256 id) {
        _requireActiveMember(memberRef);
        if (amountCents == 0) revert ZeroAmount();

        id = _appendContribution(
            memberRef,
            amountCents,
            contribType,
            noteHash,
            RecordKind.Contribution,
            ContributionStatus.Active,
            0,
            0
        );

        totalActiveCents += amountCents;
        memberTotalActiveCents[memberRef] += amountCents;
    }

    /// @notice Mark an active contribution as reversed and append an audit reversal row.
    /// @param originalId Contribution id to reverse.
    /// @param reasonCode Association-defined reason (off-chain legend).
    function reverseContribution(uint256 originalId, uint8 reasonCode, bytes32 noteHash)
        external
        onlyAdmin
        returns (uint256 reversalId)
    {
        Contribution storage original = contributions[originalId];
        if (original.id == 0) revert ContributionNotFound();
        if (original.kind != RecordKind.Contribution) revert InvalidContributionKind();
        if (contributionWasReversed[originalId]) revert AlreadyReversed();
        if (original.status != ContributionStatus.Active) revert ContributionNotActive();

        original.status = ContributionStatus.Reversed;
        contributionWasReversed[originalId] = true;

        totalActiveCents -= original.amountCents;
        memberTotalActiveCents[original.memberRef] -= original.amountCents;

        reversalId = _appendContribution(
            original.memberRef,
            original.amountCents,
            original.contribType,
            noteHash,
            RecordKind.Reversal,
            ContributionStatus.Active,
            originalId,
            reasonCode
        );

        emit ContributionReversed(reversalId, originalId, reasonCode, msg.sender);
    }

    /// @notice Record a corrected contribution after the original was reversed.
    /// @param reversesId Id of the **original** contribution (must be Reversed status).
    function recordCorrection(
        bytes32 memberRef,
        uint256 amountCents,
        ContributionType contribType,
        bytes32 noteHash,
        uint256 reversesId
    ) external onlyAdmin returns (uint256 id) {
        Contribution storage reversed = contributions[reversesId];
        if (reversed.id == 0) revert ContributionNotFound();
        if (reversed.kind != RecordKind.Contribution) revert InvalidContributionKind();
        if (reversed.status != ContributionStatus.Reversed) revert MustReverseFirst();
        if (memberRef != reversed.memberRef) revert MemberRefMismatch();
        if (correctionRecordedFor[reversesId]) revert CorrectionAlreadyRecorded();
        if (amountCents == 0) revert ZeroAmount();

        _requireActiveMember(memberRef);

        correctionRecordedFor[reversesId] = true;

        id = _appendContribution(
            memberRef,
            amountCents,
            contribType,
            noteHash,
            RecordKind.Correction,
            ContributionStatus.Active,
            reversesId,
            0
        );

        totalActiveCents += amountCents;
        memberTotalActiveCents[memberRef] += amountCents;
    }

    // -------------------------------------------------------------------------
    // Member — acknowledgement (visibility, not payment proof)
    // -------------------------------------------------------------------------

    /// @notice Member attests they have seen an active contribution or correction record.
    function acknowledgeContribution(uint256 id) external {
        Contribution storage c = contributions[id];
        if (c.id == 0) revert ContributionNotFound();
        if (c.status != ContributionStatus.Active) revert ContributionNotActive();
        if (c.kind != RecordKind.Contribution && c.kind != RecordKind.Correction) {
            revert InvalidAcknowledgementTarget();
        }

        Member storage m = members[c.memberRef];
        if (m.wallet != msg.sender) revert NotMemberWallet();

        emit ContributionAcknowledged(id, c.memberRef, msg.sender);
    }

    // -------------------------------------------------------------------------
    // Views
    // -------------------------------------------------------------------------

    function getContribution(uint256 id) external view returns (Contribution memory) {
        Contribution memory c = contributions[id];
        if (c.id == 0) revert ContributionNotFound();
        return c;
    }

    function getAssociationStats()
        external
        view
        returns (uint256 membersRegistered, uint256 activeTotalCents, uint256 contributionCount)
    {
        return (memberCount, totalActiveCents, nextContributionId - 1);
    }

    function getMemberTotalActive(bytes32 memberRef) external view returns (uint256) {
        if (!members[memberRef].exists) revert UnknownMember();
        return memberTotalActiveCents[memberRef];
    }

    function getMemberContributionCount(bytes32 memberRef) external view returns (uint256) {
        if (!members[memberRef].exists) revert UnknownMember();
        return _memberContributionIds[memberRef].length;
    }

    /// @notice Paginated contribution ids for a member (most recent last in storage order).
    /// @param limit Max 100 per call to bound RPC work.
    function getMemberContributionIds(bytes32 memberRef, uint256 offset, uint256 limit)
        external
        view
        returns (uint256[] memory ids)
    {
        if (!members[memberRef].exists) revert UnknownMember();
        if (limit > 100) revert PaginationOutOfBounds();

        uint256[] storage all = _memberContributionIds[memberRef];
        if (offset > all.length) revert PaginationOutOfBounds();

        uint256 end = offset + limit;
        if (end > all.length) end = all.length;
        uint256 size = end - offset;
        ids = new uint256[](size);
        for (uint256 i = 0; i < size; ++i) {
            ids[i] = all[offset + i];
        }
    }

    /// @notice Resolve member ref for connected wallet (member portal).
    function getMemberRefByWallet(address wallet) external view returns (bytes32 memberRef) {
        memberRef = walletToMemberRef[wallet];
        if (memberRef == bytes32(0) || !members[memberRef].exists) revert NoMemberForWallet();
    }

    function isAdmin(address account) external view returns (bool) {
        return account == admin;
    }

    // -------------------------------------------------------------------------
    // Internal
    // -------------------------------------------------------------------------

    function _requireActiveMember(bytes32 memberRef) internal view {
        Member storage m = members[memberRef];
        if (!m.exists) revert UnknownMember();
        if (!m.active) revert InactiveMember();
    }

    function _appendContribution(
        bytes32 memberRef,
        uint256 amountCents,
        ContributionType contribType,
        bytes32 noteHash,
        RecordKind kind,
        ContributionStatus status,
        uint256 relatedId,
        uint8 reasonCode
    ) internal returns (uint256 id) {
        id = nextContributionId;
        unchecked {
            ++nextContributionId;
        }

        contributions[id] = Contribution({
            id: id,
            memberRef: memberRef,
            amountCents: amountCents,
            contribType: contribType,
            recordedAt: uint64(block.timestamp),
            recordedBy: msg.sender,
            noteHash: noteHash,
            status: status,
            kind: kind,
            relatedId: relatedId,
            reasonCode: reasonCode
        });

        _memberContributionIds[memberRef].push(id);

        emit ContributionRecorded(
            id,
            memberRef,
            amountCents,
            contribType,
            kind,
            status,
            relatedId,
            reasonCode,
            noteHash,
            msg.sender,
            uint64(block.timestamp)
        );
    }

    function _linkWallet(bytes32 memberRef, address wallet) internal {
        bytes32 existing = walletToMemberRef[wallet];
        if (existing != bytes32(0) && existing != memberRef) revert WalletAlreadyLinked();
        walletToMemberRef[wallet] = memberRef;
    }

    function _unlinkWallet(address wallet) internal {
        if (wallet == address(0)) return;
        delete walletToMemberRef[wallet];
    }
}