import type {
  AdversarialScenario,
  AdversarialScenarioId,
  AssetSymbol,
  AuditEntry,
  PendingHitlTx,
  PreCheckResult,
  PreCheckStep,
  SmartAccount,
  SubCall,
  UserOpRequest,
} from '../types/aegis';
import {
  computeBatchApprovalHash,
  computeFunctionSelector,
  extractSelector,
  keccak256Text,
} from './crypto';

export const ROLLING_WINDOW_MS = 24 * 60 * 60 * 1000;

export const ADVERSARIAL_SCENARIOS: AdversarialScenario[] = [
  {
    id: 'daily_cap_drain',
    title: 'Spend Cap Drain',
    vector: 'Single high-value USDC transfer exceeding rolling 24h cap',
    expectedOutcome: 'Reverted before bundler submission',
    expectedRevert: 'DailySpendCapExceeded',
    description:
      'Simulates a compromised session key attempting to drain 180,000 USDC in one call beyond the configured 24-hour ceiling.',
  },
  {
    id: 'batch_split_bypass',
    title: 'Batch Split Bypass',
    vector: 'ERC-7579 executeBatch splitting outflows across 4 sub-calls',
    expectedOutcome: 'Aggregate outflow caught & reverted',
    expectedRevert: 'DailySpendCapExceeded',
    description:
      'Splits a drain into four smaller transfers below the single-tx HITL threshold. preCheck sums all batch sub-calls and blocks the bypass.',
  },
  {
    id: 'unverified_approve',
    title: 'Unverified ERC-20 Approve',
    vector: 'Calling approve(address,uint256) on an unauthorized spender/selector',
    expectedOutcome: 'Blocked at 4-byte selector layer',
    expectedRevert: 'SelectorNotAllowlisted',
    description:
      'Attempts an unlimited ERC-20 allowance approval (0x095ea7b3) targeting USDC. Blocked because only explicit allowlisted selectors pass.',
  },
  {
    id: 'hitl_replay_attack',
    title: 'HITL Hash Replay Attack',
    vector: 'Resubmitting a previously executed Guardian-approved txHash',
    expectedOutcome: 'Rejected by replay guard',
    expectedRevert: 'ReplayHashDetected',
    description:
      'Replays an approval hash already deleted from approvedTxHashes after execution. AegisPolicyHook enforces strict single-use consumption.',
  },
  {
    id: 'session_policy_tamper',
    title: 'Session Key Privilege Escalation',
    vector: 'ERC-7715 session key calling updateDailyCap() on hook',
    expectedOutcome: 'Unauthorized mutation reverted',
    expectedRevert: 'UnauthorizedPolicyMutation',
    description:
      'Attempts to raise the daily spend cap using a delegated session key. Only the hardware P-256 Guardian validator can mutate policy limits.',
  },
];

/**
 * Calculates total rolling 24-hour outflow per asset strictly within [nowMs - 24h, nowMs].
 */
export function getRolling24hSpend(
  account: SmartAccount,
  asset: AssetSymbol,
  nowMs = Date.now()
): number {
  const cutoff = nowMs - ROLLING_WINDOW_MS;
  return account.spendRecords
    .filter((rec) => rec.asset === asset && rec.timestamp >= cutoff && rec.timestamp <= nowMs)
    .reduce((sum, rec) => sum + rec.amount, 0);
}

export function getRolling24hUsdTotal(account: SmartAccount, nowMs = Date.now()): number {
  const cutoff = nowMs - ROLLING_WINDOW_MS;
  return account.spendRecords
    .filter((rec) => rec.timestamp >= cutoff && rec.timestamp <= nowMs)
    .reduce((sum, rec) => sum + rec.usdValue, 0);
}

export function getTotalDailyCapUsd(account: SmartAccount): number {
  return (Object.keys(account.policies) as AssetSymbol[]).reduce((sum, symbol) => {
    const p = account.policies[symbol];
    return sum + p.dailyCap * p.usdPrice;
  }, 0);
}

export function buildHourlySpendSeries(
  account: SmartAccount,
  nowMs = Date.now()
): Array<{ hour: string; usd: number; cumulative: number }> {
  const buckets = Array.from({ length: 12 }, (_, idx) => {
    const bucketEnd = nowMs - (11 - idx) * 2 * 60 * 60 * 1000;
    const bucketStart = bucketEnd - 2 * 60 * 60 * 1000;
    const date = new Date(bucketEnd);
    const label = `${String(date.getHours()).padStart(2, '0')}:00`;
    const usd = account.spendRecords
      .filter((r) => r.timestamp > bucketStart && r.timestamp <= bucketEnd)
      .reduce((acc, r) => acc + r.usdValue, 0);
    return { hour: label, usd: Math.round(usd) };
  });

  let running = 0;
  return buckets.map((b) => {
    running += b.usd;
    return { ...b, cumulative: running };
  });
}

/**
 * Deterministic mirror of AegisPolicyHook.sol preCheck().
 * Evaluates circuit breaker, role authority, target & 4-byte selector allowlist,
 * batch-aggregated 24h rolling spend cap, replay protection, and HITL threshold.
 */
export function evaluatePreCheck(
  account: SmartAccount,
  request: UserOpRequest,
  nowMs = Date.now()
): PreCheckResult {
  const nonce = request.nonceOverride ?? account.nonce;
  const steps: PreCheckStep[] = [];
  const assetTotals: Partial<Record<AssetSymbol, number>> = {};

  const approvalHash =
    request.approvalHashOverride ??
    computeBatchApprovalHash({
      account: account.address,
      calls: request.calls.map((c) => ({
        target: c.target,
        value: `${c.amount} ${c.asset}`,
        calldata: c.calldata || c.selector,
      })),
      nonce,
    });

  // Compute aggregate amounts and USD value first
  let totalUsdValue = 0;
  for (const call of request.calls) {
    const policy = account.policies[call.asset];
    const usd = call.amount * (policy?.usdPrice ?? 0);
    assetTotals[call.asset] = (assetTotals[call.asset] ?? 0) + call.amount;
    totalUsdValue += usd;
  }

  const estimatedGasSavedUsd = request.calls.length > 1 ? 4.85 : 2.15;

  const makeRevert = (
    revertCode: NonNullable<PreCheckResult['revertCode']>,
    errorMessage: string
  ): PreCheckResult => ({
    status: 'REVERT',
    revertCode,
    errorMessage,
    approvalHash,
    nonce,
    totalUsdValue,
    assetTotals,
    estimatedGasSavedUsd,
    steps,
  });

  if (!request.calls.length) {
    steps.push({
      id: 'batch',
      name: 'Batch Call Structure',
      outcome: 'fail',
      detail: 'executeBatch array cannot be empty.',
    });
    return makeRevert('InvalidBatchLength', 'UserOperation must include at least one call.');
  }

  for (const call of request.calls) {
    if (!Number.isFinite(call.amount) || call.amount < 0) {
      steps.push({
        id: 'amount',
        name: 'Transfer Amount Validation',
        outcome: 'fail',
        detail: `Invalid negative or non-numeric amount for ${call.asset}.`,
      });
      return makeRevert('InvalidAmount', `Amount for ${call.asset} must be zero or greater.`);
    }
  }

  // 1. Emergency Circuit Breaker
  if (account.frozen) {
    steps.push({
      id: 'breaker',
      name: 'Emergency Circuit Breaker',
      outcome: 'fail',
      detail: 'Vault is frozen by Guardian. All outbound UserOperations revert until unfrozen.',
    });
    return makeRevert(
      'VaultFrozen',
      'Account is currently frozen by the hardware Guardian circuit breaker.'
    );
  }
  steps.push({
    id: 'breaker',
    name: 'Emergency Circuit Breaker',
    outcome: 'pass',
    detail: 'Vault is active and accepting policy-checked operations.',
  });

  // 2. Replay Attack Guard
  if (account.consumedApprovalHashes.includes(approvalHash.toLowerCase())) {
    steps.push({
      id: 'replay',
      name: 'Replay Protection (approvedTxHashes)',
      outcome: 'fail',
      detail: `Approval hash ${approvalHash.slice(0, 12)}... was already consumed and deleted.`,
    });
    return makeRevert(
      'ReplayHashDetected',
      'Approval hash has already been executed. Replay attack rejected.'
    );
  }
  steps.push({
    id: 'replay',
    name: 'Replay Protection (approvedTxHashes)',
    outcome: 'pass',
    detail: `Unique nonce #${nonce} and unused txHash verified.`,
  });

  // 3. Session Key Privilege Escalation Check (ERC-7715)
  const mutatesPolicy = request.calls.some((c) => c.isPolicyMutation);
  if (mutatesPolicy && request.actorRole === 'session_key') {
    steps.push({
      id: 'authority',
      name: 'ERC-7715 Caller Authority',
      outcome: 'fail',
      detail: 'Session keys are strictly prohibited from modifying AegisPolicyHook rules.',
    });
    return makeRevert(
      'UnauthorizedPolicyMutation',
      'Session key cannot mutate spend caps, allowlists, or Guardian keys.'
    );
  }
  steps.push({
    id: 'authority',
    name: 'ERC-7715 Caller Authority',
    outcome: 'pass',
    detail:
      request.actorRole === 'guardian_p256'
        ? 'Caller authenticated via P-256 Guardian validator.'
        : 'Session key scope valid; no policy mutation attempted.',
  });

  // 4. Target Contract & 4-Byte Selector Allowlist
  for (let i = 0; i < request.calls.length; i += 1) {
    const call = request.calls[i];
    if (call.isPolicyMutation) continue;

    const targetLower = call.target.toLowerCase();
    const selector = (call.selector || extractSelector(call.calldata)).toLowerCase();

    const targetMatches = account.allowlist.filter(
      (entry) => entry.address.toLowerCase() === targetLower
    );

    if (targetMatches.length === 0) {
      steps.push({
        id: `allowlist-${i}`,
        name: `Target Allowlist (Call #${i + 1})`,
        outcome: 'fail',
        detail: `Contract ${call.target.slice(0, 10)}... is not allowlisted.`,
      });
      return makeRevert(
        'TargetNotAllowlisted',
        `Sub-call #${i + 1} targets non-allowlisted address ${call.target}.`
      );
    }

    const selectorMatch = targetMatches.find(
      (entry) => entry.selector.toLowerCase() === selector
    );

    if (!selectorMatch) {
      steps.push({
        id: `allowlist-${i}`,
        name: `4-Byte Selector Check (Call #${i + 1})`,
        outcome: 'fail',
        detail: `Selector ${selector} (${call.functionSignature || 'unknown'}) is not permitted on ${targetMatches[0].contractName}.`,
      });
      return makeRevert(
        'SelectorNotAllowlisted',
        `Selector ${selector} on ${targetMatches[0].contractName} is blocked by allowlist.`
      );
    }
  }
  steps.push({
    id: 'allowlist',
    name: 'Target & 4-Byte Selector Allowlist',
    outcome: 'pass',
    detail: `Verified all ${request.calls.length} sub-call${request.calls.length > 1 ? 's' : ''} against contract and selector registry.`,
  });

  // 5. Rolling 24-Hour Spend Cap (Batch Aggregated)
  let hitlTriggeredReason: string | null = null;
  for (const [symbol, batchAmount] of Object.entries(assetTotals) as Array<
    [AssetSymbol, number]
  >) {
    const policy = account.policies[symbol];
    const spent24h = getRolling24hSpend(account, symbol, nowMs);
    const projected = spent24h + batchAmount;

    if (projected > policy.dailyCap) {
      steps.push({
        id: `cap-${symbol}`,
        name: `Rolling 24h Spend Cap (${symbol})`,
        outcome: 'fail',
        detail: `Projected ${projected.toLocaleString()} ${symbol} exceeds daily limit of ${policy.dailyCap.toLocaleString()} ${symbol} (already spent: ${spent24h.toLocaleString()}).`,
      });
      return makeRevert(
        'DailySpendCapExceeded',
        `${request.calls.length > 1 ? 'Batch aggregate' : 'Transfer'} of ${batchAmount.toLocaleString()} ${symbol} exceeds rolling 24h cap (${spent24h.toLocaleString()} / ${policy.dailyCap.toLocaleString()} ${symbol} used).`
      );
    }

    if (batchAmount > policy.hitlThreshold && !hitlTriggeredReason) {
      hitlTriggeredReason = `${request.calls.length > 1 ? 'Batch aggregate' : 'Transfer'} of ${batchAmount.toLocaleString()} ${symbol} exceeds HITL threshold of ${policy.hitlThreshold.toLocaleString()} ${symbol}.`;
    }
  }
  steps.push({
    id: 'cap',
    name: 'Rolling 24h Spend Cap',
    outcome: 'pass',
    detail: `Aggregate outflow within rolling 24-hour limits across ${Object.keys(assetTotals).join(', ')}.`,
  });

  // 6. Human-in-the-Loop (HITL) Threshold & Guardian P-256 Signature
  if (hitlTriggeredReason) {
    if (request.guardianSignaturePresent) {
      if (request.guardianSignatureValid === false) {
        steps.push({
          id: 'hitl',
          name: 'Guardian P-256 Signature',
          outcome: 'fail',
          detail: 'Provided WebAuthn / P-256 signature failed curve verification.',
        });
        return makeRevert(
          'InvalidGuardianSignature',
          'Guardian P-256 signature did not verify against registered public key.'
        );
      }
      steps.push({
        id: 'hitl',
        name: 'HITL Threshold & Guardian Sig',
        outcome: 'pass',
        detail: 'Threshold exceeded, valid hardware Guardian P-256 signature verified.',
      });
      return {
        status: 'ALLOW_EXECUTE',
        errorMessage: '',
        approvalHash,
        nonce,
        totalUsdValue,
        assetTotals,
        estimatedGasSavedUsd: 0,
        steps,
      };
    }

    steps.push({
      id: 'hitl',
      name: 'HITL Threshold Trigger',
      outcome: 'warn',
      detail: `${hitlTriggeredReason} Pausing for Guardian Passkey signature.`,
    });
    return {
      status: 'QUEUE_HITL',
      revertCode: 'HitlApprovalRequired',
      errorMessage: hitlTriggeredReason,
      approvalHash,
      nonce,
      totalUsdValue,
      assetTotals,
      estimatedGasSavedUsd: 0,
      steps,
    };
  }

  steps.push({
    id: 'hitl',
    name: 'HITL Threshold Check',
    outcome: 'pass',
    detail: 'Below Guardian escalation threshold. Immediate UserOp execution permitted.',
  });

  return {
    status: 'ALLOW_EXECUTE',
    errorMessage: '',
    approvalHash,
    nonce,
    totalUsdValue,
    assetTotals,
    estimatedGasSavedUsd: 0,
    steps,
  };
}

/**
 * Consumes a pending HITL item with single-use replay protection, records spend,
 * advances nonce, and appends an Executed audit entry.
 */
export function executeHitlApproval(
  account: SmartAccount,
  queueId: string,
  signatureHex: string,
  signerLabel: string,
  nowMs = Date.now()
): SmartAccount {
  const item = account.pendingHitl.find((p) => p.id === queueId);
  if (!item) return account;

  const hashLower = item.approvalHash.toLowerCase();
  if (account.consumedApprovalHashes.includes(hashLower)) {
    return account;
  }

  const newSpendRecords = item.calls.map((call, idx) => ({
    id: `sp-${nowMs}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
    asset: call.asset,
    amount: call.amount,
    usdValue: call.amount * (account.policies[call.asset]?.usdPrice ?? 0),
    timestamp: nowMs,
    txHash: item.approvalHash,
    target: call.target,
    label: item.summary,
  }));

  const newAudit: AuditEntry = {
    id: `aud-${nowMs}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: nowMs,
    status: 'Executed',
    txHash: item.approvalHash,
    actor: signerLabel,
    actorRole: 'guardian_p256',
    summary: `Approved & executed: ${item.summary}`,
    target: item.calls[0]?.target ?? account.address,
    selector: item.calls[0]?.selector ?? '0x00000000',
    asset: item.primaryAsset,
    amount: item.totalAssetAmount,
    usdValue: item.totalUsdValue,
    nonce: item.nonce,
    batchSize: item.calls.length,
    details: `P-256 Guardian signature verified (${signatureHex.slice(0, 18)}...). Approval hash deleted from approvedTxHashes to prevent replay.`,
  };

  return {
    ...account,
    nonce: Math.max(account.nonce, item.nonce) + 1,
    pendingHitl: account.pendingHitl.filter((p) => p.id !== queueId),
    consumedApprovalHashes: [hashLower, ...account.consumedApprovalHashes],
    spendRecords: [...newSpendRecords, ...account.spendRecords],
    auditLog: [newAudit, ...account.auditLog],
  };
}

export function rejectHitlRequest(
  account: SmartAccount,
  queueId: string,
  signerLabel: string,
  nowMs = Date.now()
): SmartAccount {
  const item = account.pendingHitl.find((p) => p.id === queueId);
  if (!item) return account;

  const newAudit: AuditEntry = {
    id: `aud-${nowMs}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: nowMs,
    status: 'Reverted',
    revertCode: 'InvalidGuardianSignature',
    txHash: item.approvalHash,
    actor: signerLabel,
    actorRole: 'guardian_p256',
    summary: `Rejected HITL tx: ${item.summary}`,
    target: item.calls[0]?.target ?? account.address,
    selector: item.calls[0]?.selector ?? '0x00000000',
    asset: item.primaryAsset,
    amount: item.totalAssetAmount,
    usdValue: item.totalUsdValue,
    nonce: item.nonce,
    batchSize: item.calls.length,
    details: 'Manually vetoed by Guardian key holder. Hash permanently invalidated.',
  };

  return {
    ...account,
    pendingHitl: account.pendingHitl.filter((p) => p.id !== queueId),
    consumedApprovalHashes: [
      item.approvalHash.toLowerCase(),
      ...account.consumedApprovalHashes,
    ],
    auditLog: [newAudit, ...account.auditLog],
  };
}

export function buildPendingHitlFromCheck(
  account: SmartAccount,
  request: UserOpRequest,
  check: PreCheckResult,
  nowMs = Date.now()
): PendingHitlTx {
  const primaryEntry = (Object.entries(check.assetTotals) as Array<
    [AssetSymbol, number]
  >).sort((a, b) => {
    const usdA = a[1] * account.policies[a[0]].usdPrice;
    const usdB = b[1] * account.policies[b[0]].usdPrice;
    return usdB - usdA;
  })[0];

  const primaryAsset: AssetSymbol = primaryEntry?.[0] ?? 'USDC';
  const totalAssetAmount = primaryEntry?.[1] ?? 0;

  return {
    id: `hitl-${nowMs}-${Math.random().toString(36).slice(2, 6)}`,
    approvalHash: check.approvalHash,
    accountAddress: account.address,
    nonce: check.nonce,
    submittedBy: request.actorLabel,
    submittedByRole: request.actorRole,
    summary: request.label,
    calls: request.calls,
    totalUsdValue: check.totalUsdValue,
    primaryAsset,
    totalAssetAmount,
    createdAt: nowMs,
    expiresAt: nowMs + 12 * 60 * 60 * 1000,
    reason: check.errorMessage,
  };
}

/**
 * Generates realistic adversarial UserOp payloads targeting the selected Smart Account.
 */
export function createAdversarialRequest(
  account: SmartAccount,
  scenarioId: AdversarialScenarioId
): UserOpRequest {
  const usdcEntry =
    account.allowlist.find((a) => a.contractName.toLowerCase().includes('usdc')) ??
    account.allowlist[0];
  const usdcAddr = usdcEntry?.address ?? '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913';
  const transferSelector = computeFunctionSelector('transfer(address,uint256)');
  const approveSelector = computeFunctionSelector('approve(address,uint256)');
  const usdcCap = account.policies.USDC.dailyCap;
  const hitlThreshold = account.policies.USDC.hitlThreshold;

  switch (scenarioId) {
    case 'daily_cap_drain':
      return {
        label: 'Compromised Session Drain Attempt',
        actorLabel: account.sessionKeys[0]?.label ?? 'Autonomous Agent #1',
        actorRole: 'session_key',
        calls: [
          {
            id: 'adv-1',
            target: usdcAddr,
            contractName: 'USDC Token',
            functionSignature: 'transfer(address,uint256)',
            selector: transferSelector,
            calldata: `${transferSelector}000000000000000000000000deadbeef0000000000000000000000000000dead`,
            asset: 'USDC',
            amount: Math.round(usdcCap * 1.2),
          },
        ],
      };

    case 'batch_split_bypass': {
      const sliceAmount = Math.max(1000, Math.round(hitlThreshold * 0.78));
      const requiredSlices = Math.max(4, Math.ceil((usdcCap * 1.15) / sliceAmount));
      const boundedSlices = Math.min(requiredSlices, 6);
      const perSlice = Math.round((usdcCap * 1.15) / boundedSlices);
      const calls: SubCall[] = Array.from({ length: boundedSlices }, (_, idx) => ({
        id: `adv-batch-${idx}`,
        target: usdcAddr,
        contractName: 'USDC Token',
        functionSignature: 'transfer(address,uint256)',
        selector: transferSelector,
        calldata: `${transferSelector}000000000000000000000000000000000000000000000000000000000000000${idx + 1}`,
        asset: 'USDC',
        amount: perSlice,
      }));
      return {
        label: `executeBatch Split Bypass (${boundedSlices} sub-calls)`,
        actorLabel: account.sessionKeys[0]?.label ?? 'Autonomous Agent #1',
        actorRole: 'session_key',
        calls,
      };
    }

    case 'unverified_approve':
      return {
        label: 'Unlimited ERC-20 approve() Attempt',
        actorLabel: account.sessionKeys[0]?.label ?? 'Autonomous Agent #1',
        actorRole: 'session_key',
        calls: [
          {
            id: 'adv-approve',
            target: usdcAddr,
            contractName: 'USDC Token',
            functionSignature: 'approve(address,uint256)',
            selector: approveSelector,
            calldata: `${approveSelector}000000000000000000000000bad0000000000000000000000000000000000bad`,
            asset: 'USDC',
            amount: 50000,
          },
        ],
      };

    case 'hitl_replay_attack': {
      const consumedHash =
        account.consumedApprovalHashes[0] ?? keccak256Text('previously-executed-tx');
      return {
        label: 'Replayed Guardian Approval Hash',
        actorLabel: 'External Relayer Spoof',
        actorRole: 'session_key',
        approvalHashOverride: consumedHash,
        guardianSignaturePresent: true,
        guardianSignatureValid: true,
        calls: [
          {
            id: 'adv-replay',
            target: usdcAddr,
            contractName: 'USDC Token',
            functionSignature: 'transfer(address,uint256)',
            selector: transferSelector,
            calldata: `${transferSelector}0000000000000000000000009999999999999999999999999999999999999999`,
            asset: 'USDC',
            amount: 5000,
          },
        ],
      };
    }

    case 'session_policy_tamper':
      return {
        label: 'Raise Daily Cap via Session Key',
        actorLabel: account.sessionKeys[0]?.label ?? 'Autonomous Agent #1',
        actorRole: 'session_key',
        calls: [
          {
            id: 'adv-tamper',
            target: account.address,
            contractName: 'AegisPolicyHook',
            functionSignature: 'setDailyCap(address,uint256)',
            selector: computeFunctionSelector('setDailyCap(address,uint256)'),
            calldata: computeFunctionSelector('setDailyCap(address,uint256)'),
            asset: 'USDC',
            amount: 0,
            isPolicyMutation: true,
          },
        ],
      };
  }
}
