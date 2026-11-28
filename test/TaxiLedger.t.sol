// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {TaxiLedger} from "../src/TaxiLedger.sol";

contract TaxiLedgerTest is Test {
    TaxiLedger internal ledger;
    address internal admin = makeAddr("admin");
    address internal memberWallet = makeAddr("member");
    address internal stranger = makeAddr("stranger");

    bytes32 internal constant NAME_HASH = keccak256(bytes("Gauteng Demo Taxi Association"));
    bytes32 internal constant REF_JHB_001 = keccak256(bytes("JHB-001"));
    bytes32 internal constant REF_JHB_002 = keccak256(bytes("JHB-002"));

    function setUp() public {
        ledger = new TaxiLedger(NAME_HASH, admin);
    }

    function test_Initialization() public view {
        assertEq(ledger.associationNameHash(), NAME_HASH);
        assertEq(ledger.admin(), admin);
        assertTrue(ledger.isAdmin(admin));
    }

    function test_RegisterMember_OnlyAdmin() public {
        vm.prank(stranger);
        vm.expectRevert(TaxiLedger.OnlyAdmin.selector);
        ledger.registerMember(REF_JHB_001, memberWallet);
    }

    function test_RegisterMember_Success() public {
        vm.prank(admin);
        ledger.registerMember(REF_JHB_001, memberWallet);

        (bytes32 ref, address wallet, uint64 registeredAt, bool active, bool exists) = ledger.members(REF_JHB_001);
        assertEq(ref, REF_JHB_001);
        assertEq(wallet, memberWallet);
        assertTrue(active);
        assertTrue(exists);
        assertGt(registeredAt, 0);
        assertEq(ledger.memberCount(), 1);
        assertEq(ledger.walletToMemberRef(memberWallet), REF_JHB_001);
    }

    function test_RegisterMember_DuplicateReverts() public {
        vm.startPrank(admin);
        ledger.registerMember(REF_JHB_001, memberWallet);
        vm.expectRevert(TaxiLedger.MemberAlreadyExists.selector);
        ledger.registerMember(REF_JHB_001, memberWallet);
        vm.stopPrank();
    }

    function test_RecordContribution_UpdatesTotals() public {
        vm.startPrank(admin);
        ledger.registerMember(REF_JHB_001, memberWallet);
        uint256 id = ledger.recordContribution(REF_JHB_001, 35_000, TaxiLedger.ContributionType.Monthly, bytes32(0));
        vm.stopPrank();

        assertEq(id, 1);
        TaxiLedger.Contribution memory c = ledger.getContribution(id);
        assertEq(uint8(c.status), uint8(TaxiLedger.ContributionStatus.Active));
        assertEq(uint8(c.kind), uint8(TaxiLedger.RecordKind.Contribution));
        assertEq(ledger.totalActiveCents(), 35_000);
        assertEq(ledger.getMemberTotalActive(REF_JHB_001), 35_000);

        (uint256 membersRegistered, uint256 activeTotalCents, uint256 contributionCount) = ledger.getAssociationStats();
        assertEq(membersRegistered, 1);
        assertEq(activeTotalCents, 35_000);
        assertEq(contributionCount, 1);
    }

    function test_ReverseAndCorrect_MaintainsAuditTrail() public {
        vm.startPrank(admin);
        ledger.registerMember(REF_JHB_001, memberWallet);
        uint256 originalId = ledger.recordContribution(REF_JHB_001, 50_000, TaxiLedger.ContributionType.Monthly, bytes32(0));
        assertEq(ledger.totalActiveCents(), 50_000);

        uint256 reversalId = ledger.reverseContribution(originalId, 1, keccak256("wrong amount"));
        assertTrue(ledger.contributionWasReversed(originalId));
        assertEq(ledger.totalActiveCents(), 0);

        TaxiLedger.Contribution memory orig = ledger.getContribution(originalId);
        assertEq(uint8(orig.status), uint8(TaxiLedger.ContributionStatus.Reversed));

        TaxiLedger.Contribution memory rev = ledger.getContribution(reversalId);
        assertEq(uint8(rev.kind), uint8(TaxiLedger.RecordKind.Reversal));
        assertEq(rev.relatedId, originalId);

        uint256 correctedId =
            ledger.recordCorrection(REF_JHB_001, 100_000, TaxiLedger.ContributionType.Monthly, bytes32(0), originalId);
        assertEq(ledger.totalActiveCents(), 100_000);
        assertEq(ledger.getMemberTotalActive(REF_JHB_001), 100_000);

        TaxiLedger.Contribution memory corr = ledger.getContribution(correctedId);
        assertEq(uint8(corr.kind), uint8(TaxiLedger.RecordKind.Correction));
        assertEq(corr.relatedId, originalId);
        vm.stopPrank();

        vm.prank(admin);
        vm.expectRevert(TaxiLedger.AlreadyReversed.selector);
        ledger.reverseContribution(originalId, 1, bytes32(0));

        vm.prank(admin);
        vm.expectRevert(TaxiLedger.CorrectionAlreadyRecorded.selector);
        ledger.recordCorrection(REF_JHB_001, 90_000, TaxiLedger.ContributionType.Monthly, bytes32(0), originalId);
    }

    function test_Acknowledge_OnlyMemberWallet() public {
        vm.startPrank(admin);
        ledger.registerMember(REF_JHB_001, memberWallet);
        uint256 id = ledger.recordContribution(REF_JHB_001, 10_000, TaxiLedger.ContributionType.Membership, bytes32(0));
        vm.stopPrank();

        vm.prank(stranger);
        vm.expectRevert(TaxiLedger.NotMemberWallet.selector);
        ledger.acknowledgeContribution(id);

        vm.prank(memberWallet);
        vm.expectEmit(true, true, true, true);
        emit TaxiLedger.ContributionAcknowledged(id, REF_JHB_001, memberWallet);
        ledger.acknowledgeContribution(id);
    }

    function test_TransferAdmin() public {
        address newAdmin = makeAddr("newAdmin");
        vm.prank(admin);
        ledger.transferAdmin(newAdmin);
        assertEq(ledger.admin(), newAdmin);

        vm.prank(admin);
        vm.expectRevert(TaxiLedger.OnlyAdmin.selector);
        ledger.registerMember(REF_JHB_002, address(0));
    }

    function test_Pagination() public {
        vm.startPrank(admin);
        ledger.registerMember(REF_JHB_001, memberWallet);
        for (uint256 i = 0; i < 5; ++i) {
            ledger.recordContribution(REF_JHB_001, 1_000 * (i + 1), TaxiLedger.ContributionType.Other, bytes32(0));
        }
        vm.stopPrank();

        uint256[] memory page = ledger.getMemberContributionIds(REF_JHB_001, 0, 3);
        assertEq(page.length, 3);
        assertEq(page[0], 1);
        assertEq(page[2], 3);

        uint256[] memory page2 = ledger.getMemberContributionIds(REF_JHB_001, 3, 10);
        assertEq(page2.length, 2);
        assertEq(page2[1], 5);
    }

    function test_DeactivatedMemberCannotReceiveContribution() public {
        vm.startPrank(admin);
        ledger.registerMember(REF_JHB_001, memberWallet);
        ledger.deactivateMember(REF_JHB_001);
        vm.expectRevert(TaxiLedger.InactiveMember.selector);
        ledger.recordContribution(REF_JHB_001, 1_000, TaxiLedger.ContributionType.Monthly, bytes32(0));
        vm.stopPrank();
    }
}