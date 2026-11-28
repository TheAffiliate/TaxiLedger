// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Script, console2} from "forge-std/Script.sol";
import {TaxiLedger} from "../src/TaxiLedger.sol";

/// @notice Deploy one TaxiLedger instance per taxi association.
/// forge script script/Deploy.s.sol:Deploy --rpc-url fuji --broadcast --verify
contract Deploy is Script {
    function run() external returns (TaxiLedger ledger) {
        string memory name = vm.envOr("ASSOCIATION_NAME", string("Gauteng Demo Taxi Association"));
        bytes32 nameHash = keccak256(bytes(name));

        // Wallet: set DEPLOYER_PRIVATE_KEY in .env and use --private-key in deploy script / deploy-fuji.ps1.
        // Avoid vm.envUint here — Foundry may fail to parse 64-char hex from .env as uint256.
        vm.startBroadcast();
        address admin = vm.envOr("ADMIN_ADDRESS", msg.sender);
        ledger = new TaxiLedger(nameHash, admin);
        vm.stopBroadcast();

        console2.log("TaxiLedger deployed at:", address(ledger));
        console2.log("Association name hash:", vm.toString(nameHash));
        console2.log("Admin:", admin);
    }
}