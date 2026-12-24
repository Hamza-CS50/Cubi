export type AssetSymbol = 'ETH' | 'USDC' | 'WBTC' | 'ARB';

export type NetworkName = 'Base Mainnet' | 'Arbitrum One' | 'Ethereum Mainnet';

export type SignerRole = 'session_key' | 'guardian_p256';

export type AuditStatus =
  | 'Executed'
  | 'Queued HITL'
  | 'Reverted'
  | 'Policy Updated'
  | 'Vault Frozen'
  | 'Vault Unfrozen';

export type RevertCode =
  | 'VaultFrozen'
  | 'TargetNotAllowlisted'
  | 'SelectorNotAllowlisted'
  | 'DailySpendCapExceeded'
  | 'HitlApprovalRequired'
  | 'ReplayHashDetected'
  | 'UnauthorizedPolicyMutation'
  | 'InvalidGuardianSignature'
  | 'InvalidBatchLength'
  | 'InvalidAmount';

export interface AssetPolicy {
  symbol: AssetSymbol;
  name: string;
  decimals: number;
  usdPrice: number;
  tokenAddress: string | null; // null for native ETH
  dailyCap: number;
  hitlThreshold: number;
}

export interface SpendRecord {
  id: string;
  asset: AssetSymbol;
  amount: number;
  usdValue: number;
  timestamp: number;
  txHash: string;
  target: string;
  label: string;
}

export interface AllowlistEntry {
  id: string;
  contractName: string;
  address: string;
  functionSignature: string;
  selector: string; // 4-byte hex e.g. 0xa9059cbb
  riskLevel: 'Low' | 'Medium' | 'Elevated';
  addedAt: number;
  addedBy: string;
}

export interface SessionKeyPermission {
  id: string;
  label: string;
  agentType: string;
  address: string;
  active: boolean;
  expiresAt: number;
  maxPerTxUsd: number;
  allowedAssets: AssetSymbol[];
  canModifyPolicies: false; // Hard-enforced ERC-7715 invariant
  lastUsedAt: number | null;
}

export interface SubCall {
  id: string;
  target: string;
  contractName?: string;
  functionSignature: string;
  selector: string;
  calldata: string;
  asset: AssetSymbol;
  amount: number;
  isPolicyMutation?: boolean;
}

export interface PendingHitlTx {
  id: string;
  approvalHash: string;
  accountAddress: string;
  nonce: number;
  submittedBy: string;
  submittedByRole: SignerRole;
  summary: string;
  calls: SubCall[];
  totalUsdValue: number;
  primaryAsset: AssetSymbol;
  totalAssetAmount: number;
  createdAt: number;
  expiresAt: number;
  reason: string;
}

export interface AuditEntry {
  id: string;
  timestamp: number;
  status: AuditStatus;
  revertCode?: RevertCode;
  txHash: string;
  actor: string;
  actorRole: SignerRole;
  summary: string;
  target: string;
  selector: string;
  asset?: AssetSymbol;
  amount?: number;
  usdValue?: number;
  nonce: number;
  details: string;
  batchSize?: number;
}

export interface GuardianPasskey {
  id: string;
  label: string;
  credentialType: 'WebAuthn Hardware' | 'P-256 Enclave';
  publicKeyX: string;
  publicKeyY: string;
  registeredAt: number;
  lastSignedAt: number | null;
}

export interface SmartAccount {
  id: string;
  name: string;
  address: string;
  implementation: 'Safe7579' | 'ZeroDev Kernel v3';
  network: NetworkName;
  entryPointVersion: 'v0.7';
  frozen: boolean;
  nonce: number;
  policies: Record<AssetSymbol, AssetPolicy>;
  allowlist: AllowlistEntry[];
  sessionKeys: SessionKeyPermission[];
  spendRecords: SpendRecord[];
  pendingHitl: PendingHitlTx[];
  consumedApprovalHashes: string[];
  auditLog: AuditEntry[];
  guardianKeys: GuardianPasskey[];
}

export interface PreCheckStep {
  id: string;
  name: string;
  outcome: 'pass' | 'warn' | 'fail' | 'skip';
  detail: string;
}

export interface UserOpRequest {
  label: string;
  actorLabel: string;
  actorRole: SignerRole;
  calls: SubCall[];
  nonceOverride?: number;
  approvalHashOverride?: string;
  guardianSignaturePresent?: boolean;
  guardianSignatureValid?: boolean;
  paymasterSponsored?: boolean;
}

export interface PreCheckResult {
  status: 'ALLOW_EXECUTE' | 'QUEUE_HITL' | 'REVERT';
  revertCode?: RevertCode;
  errorMessage: string;
  approvalHash: string;
  nonce: number;
  totalUsdValue: number;
  assetTotals: Partial<Record<AssetSymbol, number>>;
  estimatedGasSavedUsd: number;
  steps: PreCheckStep[];
}

export type AdversarialScenarioId =
  | 'daily_cap_drain'
  | 'batch_split_bypass'
  | 'unverified_approve'
  | 'hitl_replay_attack'
  | 'session_policy_tamper';

export interface AdversarialScenario {
  id: AdversarialScenarioId;
  title: string;
  vector: string;
  expectedOutcome: string;
  expectedRevert: RevertCode;
  description: string;
}
