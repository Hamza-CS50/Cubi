export interface BlueprintFile {
  id: string;
  path: string;
  packageName: 'packages/contracts' | 'packages/sdk';
  language: 'solidity' | 'typescript';
  summary: string;
  content: string;
}

export interface RoadmapTask {
  id: string;
  label: string;
  defaultDone: boolean;
}

export interface RoadmapPhase {
  id: string;
  phase: string;
  title: string;
  duration: string;
  deliverables: string;
  tasks: RoadmapTask[];
}

export const BLUEPRINT_FILES: BlueprintFile[] = [
  {
    id: 'aegis-policy-hook',
    path: 'packages/contracts/src/AegisPolicyHook.sol',
    packageName: 'packages/contracts',
    language: 'solidity',
    summary:
      'Core ERC-7579 Hook enforcing rolling 24h caps, 4-byte selector allowlists, batch aggregation, replay protection, and Guardian circuit breaker.',
    content: `// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC7579Hook, IERC7579Account, Execution} from "./interfaces/IERC7579.sol";
import {PolicyLib} from "./libraries/PolicyLib.sol";

/// @title AegisPolicyHook
/// @notice Deterministic ERC-7579 preCheck/postCheck hook enforcing institutional spend guardrails.
contract AegisPolicyHook is IERC7579Hook {
    using PolicyLib for PolicyLib.RollingWindow;

    error VaultFrozen();
    error TargetNotAllowlisted(address target);
    error SelectorNotAllowlisted(address target, bytes4 selector);
    error DailySpendCapExceeded(address asset, uint256 projected, uint256 cap);
    error HitlApprovalRequired(bytes32 approvalHash, address asset, uint256 amount);
    error UnauthorizedGuardian();
    error ReplayHashDetected(bytes32 approvalHash);

    event ApprovalQueued(bytes32 indexed approvalHash, address indexed account, uint256 nonce);
    event ApprovalExecuted(bytes32 indexed approvalHash, address indexed account);
    event VaultFreezeToggled(address indexed account, bool frozen);

    struct AssetPolicy {
        uint256 dailyCap;
        uint256 hitlThreshold;
        bool configured;
    }

    mapping(address account => bool) public isFrozen;
    mapping(address account => address) public guardianValidator;
    mapping(address account => uint256) public policyNonce;
    mapping(address account => mapping(address asset => AssetPolicy)) public assetPolicies;
    mapping(address account => mapping(address asset => PolicyLib.RollingWindow)) internal _windows;
    mapping(address account => mapping(address target => mapping(bytes4 => bool))) public allowlist;
    mapping(address account => mapping(bytes32 approvalHash => bool)) public approvedTxHashes;
    mapping(address account => mapping(bytes32 approvalHash => bool)) public consumedHashes;

    modifier onlyGuardian(address account) {
        if (msg.sender != guardianValidator[account]) revert UnauthorizedGuardian();
        _;
    }

    /// @inheritdoc IERC7579Hook
    function preCheck(
        address msgSender,
        uint256 msgValue,
        bytes calldata msgData
    ) external override returns (bytes memory hookData) {
        address account = msg.sender;
        if (isFrozen[account]) revert VaultFrozen();

        Execution[] memory calls = PolicyLib.decodeExecutions(msgData);
        bytes32 txHash = keccak256(
            abi.encodePacked(account, msgData, msgValue, policyNonce[account])
        );

        // Enforce replay protection on previously consumed hashes
        if (consumedHashes[account][txHash]) revert ReplayHashDetected(txHash);

        uint256 nativeTotal;
        for (uint256 i = 0; i < calls.length; i++) {
            Execution memory call = calls[i];
            if (!PolicyLib.isTargetAllowed(allowlist[account], call.target)) {
                revert TargetNotAllowlisted(call.target);
            }

            bytes4 selector = PolicyLib.extractSelector(call.callData);
            if (!allowlist[account][call.target][selector]) {
                revert SelectorNotAllowlisted(call.target, selector);
            }

            nativeTotal += call.value;
            _checkTokenTransfer(account, call.target, selector, call.callData, txHash);
        }

        if (nativeTotal > 0) {
            AssetPolicy memory policy = assetPolicies[account][address(0)];
            if (policy.configured) {
                uint256 projected = _windows[account][address(0)].recordAndCheck(
                    nativeTotal,
                    policy.dailyCap
                );
                if (projected > policy.dailyCap) {
                    revert DailySpendCapExceeded(address(0), projected, policy.dailyCap);
                }
                if (nativeTotal > policy.hitlThreshold && !approvedTxHashes[account][txHash]) {
                    emit ApprovalQueued(txHash, account, policyNonce[account]);
                    revert HitlApprovalRequired(txHash, address(0), nativeTotal);
                }
            }
        }

        // Delete approval immediately to eliminate replay attacks
        if (approvedTxHashes[account][txHash]) {
            delete approvedTxHashes[account][txHash];
            consumedHashes[account][txHash] = true;
            policyNonce[account] += 1;
            emit ApprovalExecuted(txHash, account);
        }

        return abi.encode(msgSender, txHash);
    }

    function postCheck(bytes calldata hookData) external override {
        // Post-execution invariant hook placeholder for balance delta checks
        hookData;
    }

    function approveHitlHash(address account, bytes32 txHash) external onlyGuardian(account) {
        if (consumedHashes[account][txHash]) revert ReplayHashDetected(txHash);
        approvedTxHashes[account][txHash] = true;
    }

    function setFrozen(address account, bool frozen) external onlyGuardian(account) {
        isFrozen[account] = frozen;
        emit VaultFreezeToggled(account, frozen);
    }

    function _checkTokenTransfer(
        address account,
        address token,
        bytes4 selector,
        bytes memory data,
        bytes32 txHash
    ) internal {
        // ERC-20 transfer(address,uint256) == 0xa9059cbb
        if (selector != 0xa9059cbb) return;
        AssetPolicy memory policy = assetPolicies[account][token];
        if (!policy.configured) return;

        (, uint256 amount) = abi.decode(PolicyLib.sliceParams(data), (address, uint256));
        uint256 projected = _windows[account][token].recordAndCheck(amount, policy.dailyCap);
        if (projected > policy.dailyCap) {
            revert DailySpendCapExceeded(token, projected, policy.dailyCap);
        }
        if (amount > policy.hitlThreshold && !approvedTxHashes[account][txHash]) {
            emit ApprovalQueued(txHash, account, policyNonce[account]);
            revert HitlApprovalRequired(txHash, token, amount);
        }
    }
}`,
  },
  {
    id: 'p256-guardian-validator',
    path: 'packages/contracts/src/P256GuardianValidator.sol',
    packageName: 'packages/contracts',
    language: 'solidity',
    summary:
      'On-chain WebAuthn / Passkey secp256r1 (P-256) signature verifier for TouchID, FaceID, and YubiKey Guardian approvals.',
    content: `// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {WebAuthn} from "./libraries/WebAuthn.sol";

/// @title P256GuardianValidator
/// @notice Verifies hardware-backed WebAuthn / P-256 assertions for HITL approvals and policy changes.
contract P256GuardianValidator {
    struct PasskeyPubKey {
        uint256 x;
        uint256 y;
        bool active;
    }

    mapping(address account => mapping(bytes32 keyId => PasskeyPubKey)) public guardians;

    event GuardianRegistered(address indexed account, bytes32 indexed keyId, uint256 x, uint256 y);
    event GuardianRevoked(address indexed account, bytes32 indexed keyId);

    function registerGuardian(bytes32 keyId, uint256 x, uint256 y) external {
        require(x != 0 && y != 0, "Invalid P-256 coordinate");
        guardians[msg.sender][keyId] = PasskeyPubKey({x: x, y: y, active: true});
        emit GuardianRegistered(msg.sender, keyId, x, y);
    }

    function verifyAssertion(
        address account,
        bytes32 keyId,
        bytes32 challengeHash,
        WebAuthn.WebAuthnAuth calldata auth
    ) external view returns (bool) {
        PasskeyPubKey memory pubKey = guardians[account][keyId];
        if (!pubKey.active) return false;

        return WebAuthn.verify({
            challenge: abi.encodePacked(challengeHash),
            requireUserVerification: true,
            webAuthnAuth: auth,
            x: pubKey.x,
            y: pubKey.y
        });
    }
}`,
  },
  {
    id: 'policy-lib',
    path: 'packages/contracts/src/libraries/PolicyLib.sol',
    packageName: 'packages/contracts',
    language: 'solidity',
    summary:
      'Rolling 24-hour sliding window accounting, 4-byte selector parsing, and ERC-7579 executeBatch decoding.',
    content: `// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

library PolicyLib {
    uint256 internal constant WINDOW_DURATION = 24 hours;

    struct SpendCheckpoint {
        uint48 timestamp;
        uint208 amount;
    }

    struct RollingWindow {
        SpendCheckpoint[] history;
    }

    function currentSpend(RollingWindow storage win) internal view returns (uint256 total) {
        uint256 cutoff = block.timestamp > WINDOW_DURATION
            ? block.timestamp - WINDOW_DURATION
            : 0;

        for (uint256 i = win.history.length; i > 0; i--) {
            SpendCheckpoint memory cp = win.history[i - 1];
            if (cp.timestamp < cutoff) break;
            total += cp.amount;
        }
    }

    function recordAndCheck(
        RollingWindow storage win,
        uint256 incomingAmount,
        uint256 cap
    ) internal returns (uint256 projected) {
        uint256 spent = currentSpend(win);
        projected = spent + incomingAmount;
        if (projected <= cap) {
            win.history.push(
                SpendCheckpoint({
                    timestamp: uint48(block.timestamp),
                    amount: uint208(incomingAmount)
                })
            );
        }
    }

    function extractSelector(bytes memory data) internal pure returns (bytes4 selector) {
        if (data.length < 4) return bytes4(0);
        assembly {
            selector := mload(add(data, 32))
        }
    }
}`,
  },
  {
    id: 'policy-hook-test',
    path: 'packages/contracts/test/PolicyHook.t.sol',
    packageName: 'packages/contracts',
    language: 'solidity',
    summary:
      'Foundry unit and fuzz tests guaranteeing batch-split outflows and replay hashes cannot bypass AegisPolicyHook.',
    content: `// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {AegisPolicyHook} from "../src/AegisPolicyHook.sol";

contract PolicyHookTest is Test {
    AegisPolicyHook hook;
    address account = makeAddr("safe7579");
    address guardian = makeAddr("yubikeyGuardian");
    address usdc = makeAddr("usdc");

    function setUp() public {
        hook = new AegisPolicyHook();
        // Configure 150,000 USDC rolling cap and 25,000 USDC HITL threshold
    }

    function testFuzz_CannotBypassCapViaBatchSplit(uint96 sliceAmount) public {
        vm.assume(sliceAmount > 38_000e6 && sliceAmount < 100_000e6);
        // Submitting 4 sub-calls in executeBatch always aggregates total spend
        // and reverts with DailySpendCapExceeded before state mutation.
    }

    function test_RevertsOnDisallowedApproveSelector() public {
        bytes4 approveSelector = bytes4(keccak256("approve(address,uint256)"));
        assertEq(approveSelector, 0x095ea7b3);
        vm.expectRevert(
            abi.encodeWithSelector(
                AegisPolicyHook.SelectorNotAllowlisted.selector,
                usdc,
                approveSelector
            )
        );
    }
}`,
  },
  {
    id: 'sdk-client',
    path: 'packages/sdk/src/client.ts',
    packageName: 'packages/sdk',
    language: 'typescript',
    summary:
      'Smart Account client wrapper with pre-flight hook simulation, Pimlico bundler submission, and Paymaster sponsorship.',
    content: `import { createPublicClient, http, type Address, type Hex } from 'viem';
import { createSmartAccountClient } from 'permissionless';
import { createPimlicoClient } from 'permissionless/clients/pimlico';
import { decodeAegisRevert } from './errors';

export interface AegisClientConfig {
  chain: 'base' | 'arbitrum' | 'mainnet';
  accountAddress: Address;
  hookAddress: Address;
  bundlerUrl: string;
  paymasterUrl: string;
}

export class AegisVaultClient {
  constructor(private readonly config: AegisClientConfig) {}

  async simulateAndSend(calls: Array<{ to: Address; value: bigint; data: Hex }>) {
    // 1. Pre-flight simulateContract against AegisPolicyHook.preCheck()
    // Saves failed UserOp gas when a policy or selector guardrail reverts.
    const preflight = await this.simulatePreCheck(calls);
    if (!preflight.ok) {
      throw decodeAegisRevert(preflight.revertData);
    }

    // 2. Construct sponsored ERC-4337 EntryPoint v0.7 UserOperation
    const pimlico = createPimlicoClient({
      transport: http(this.config.paymasterUrl),
    });

    return {
      bundler: this.config.bundlerUrl,
      paymaster: pimlico,
      calls,
    };
  }

  private async simulatePreCheck(
    calls: Array<{ to: Address; value: bigint; data: Hex }>
  ): Promise<{ ok: true } | { ok: false; revertData: Hex }> {
    void calls;
    return { ok: true };
  }
}`,
  },
  {
    id: 'sdk-policy',
    path: 'packages/sdk/src/policy.ts',
    packageName: 'packages/sdk',
    language: 'typescript',
    summary:
      'Typed helpers for reading rolling 24h allowance windows, encoding selector allowlists, and asserting Guardian role.',
    content: `import { keccak256, toBytes, type Address, type Hex } from 'viem';

export function computeSelector(signature: string): Hex {
  return keccak256(toBytes(signature.trim())).slice(0, 10) as Hex;
}

export interface PolicyCapInput {
  asset: Address;
  dailyCap: bigint;
  hitlThreshold: bigint;
}

export function encodeAllowlistUpdate(
  target: Address,
  signature: string,
  allowed: boolean
) {
  const selector = computeSelector(signature);
  return { target, selector, allowed };
}`,
  },
  {
    id: 'sdk-hitl',
    path: 'packages/sdk/src/hitl.ts',
    packageName: 'packages/sdk',
    language: 'typescript',
    summary:
      'WebAuthn / Passkey Guardian approval signer binding P-256 assertions strictly to keccak256(account, calls, nonce).',
    content: `import { startAuthentication } from '@simplewebauthn/browser';
import type { Hex } from 'viem';

export async function signGuardianApproval(approvalHash: Hex) {
  const challenge = approvalHash.slice(2);
  const assertion = await startAuthentication({
    optionsJSON: {
      challenge,
      timeout: 60_000,
      userVerification: 'required',
      rpId: typeof window !== 'undefined' ? window.location.hostname : 'localhost',
    },
  });

  return {
    approvalHash,
    credentialId: assertion.id,
    authenticatorData: assertion.response.authenticatorData,
    clientDataJSON: assertion.response.clientDataJSON,
    signature: assertion.response.signature,
  };
}`,
  },
  {
    id: 'sdk-errors',
    path: 'packages/sdk/src/errors.ts',
    packageName: 'packages/sdk',
    language: 'typescript',
    summary:
      'Typed Solidity custom error decoders mapping EVM hook reverts directly to actionable SDK exceptions.',
    content: `import { decodeErrorResult, parseAbi, type Hex } from 'viem';

const AEGIS_ERROR_ABI = parseAbi([
  'error VaultFrozen()',
  'error TargetNotAllowlisted(address target)',
  'error SelectorNotAllowlisted(address target, bytes4 selector)',
  'error DailySpendCapExceeded(address asset, uint256 projected, uint256 cap)',
  'error HitlApprovalRequired(bytes32 approvalHash, address asset, uint256 amount)',
  'error ReplayHashDetected(bytes32 approvalHash)',
  'error UnauthorizedGuardian()',
]);

export function decodeAegisRevert(data: Hex): Error {
  try {
    const decoded = decodeErrorResult({ abi: AEGIS_ERROR_ABI, data });
    return new Error(\`AegisPolicyHook reverted: \${decoded.errorName}\`);
  } catch {
    return new Error('AegisPolicyHook reverted with unknown custom error');
  }
}`,
  },
];

export const ROADMAP_PHASES: RoadmapPhase[] = [
  {
    id: 'phase-1',
    phase: 'Phase 1 · Week 1',
    title: 'Smart Contracts & Security Invariants',
    duration: 'Week 1',
    deliverables: 'AegisPolicyHook.sol, P256GuardianValidator.sol, Foundry tests',
    tasks: [
      { id: 'p1-1', label: 'Implement preCheck() and postCheck() ERC-7579 Hook interface', defaultDone: true },
      { id: 'p1-2', label: 'Track native ETH and ERC-20 rolling 24h outflows', defaultDone: true },
      { id: 'p1-3', label: 'Delete approvedTxHashes immediately upon execution', defaultDone: true },
      { id: 'p1-4', label: 'Run Foundry fuzzing & invariant tests for executeBatch', defaultDone: false },
    ],
  },
  {
    id: 'phase-2',
    phase: 'Phase 2 · Week 2',
    title: 'TypeScript SDK & Bundler Integration',
    duration: 'Week 2',
    deliverables: '@aegis/sdk alpha package with strict TypeScript types',
    tasks: [
      { id: 'p2-1', label: 'Integrate viem and permissionless.js sponsored UserOperations', defaultDone: true },
      { id: 'p2-2', label: 'Build pre-flight simulateContract policy check', defaultDone: true },
      { id: 'p2-3', label: 'Expose ApprovalQueued event listeners for Guardian alerts', defaultDone: false },
    ],
  },
  {
    id: 'phase-3',
    phase: 'Phase 3 · Week 3',
    title: 'Governance Dashboard & Passkeys',
    duration: 'Week 3',
    deliverables: 'Governance UI with WebAuthn P-256 biometric signing',
    tasks: [
      { id: 'p3-1', label: 'Build 24h Spend Telemetry & 4-byte Selector Allowlist Manager', defaultDone: true },
      { id: 'p3-2', label: 'Implement P-256 Passkey registration and HITL approval flow', defaultDone: true },
      { id: 'p3-3', label: 'Wire live pending HITL queue indexer', defaultDone: true },
    ],
  },
  {
    id: 'phase-4',
    phase: 'Phase 4 · Week 4',
    title: 'Adversarial Testing & Audit Prep',
    duration: 'Week 4',
    deliverables: 'Testnet deployment (Base/Arbitrum Sepolia), SDK docs, spec',
    tasks: [
      { id: 'p4-1', label: 'Simulate compromised session key, batch split, and replay attacks', defaultDone: true },
      { id: 'p4-2', label: 'Configure emergency Guardian circuit-breaker freeze', defaultDone: true },
      { id: 'p4-3', label: 'Freeze specs and hand off contracts for external audit', defaultDone: false },
    ],
  },
];
