import test from 'node:test';
import assert from 'node:assert/strict';
import { computeFunctionSelector, extractSelector } from './crypto';
import {
  createAdversarialRequest,
  evaluatePreCheck,
  executeHitlApproval,
  getRolling24hSpend,
} from './policyEngine';
import { createSeedAccounts } from './seedData';

const FIXED_NOW = 1_760_000_000_000;

test('computeFunctionSelector returns exact EVM 4-byte keccak256 selectors', () => {
  assert.equal(computeFunctionSelector('transfer(address,uint256)'), '0xa9059cbb');
  assert.equal(computeFunctionSelector('approve(address,uint256)'), '0x095ea7b3');
  assert.equal(
    computeFunctionSelector('transfer(address to, uint256 amount)'),
    '0xa9059cbb'
  );
  assert.equal(computeFunctionSelector('native()'), '0x00000000');
  assert.equal(extractSelector('0x'), '0x00000000');
  assert.equal(extractSelector('0xa9059cbb00000000'), '0xa9059cbb');
});

test('rolling 24h spend calculation excludes records older than 24 hours', () => {
  const account = createSeedAccounts(FIXED_NOW)[0];
  const initialUsdc = getRolling24hSpend(account, 'USDC', FIXED_NOW);
  account.spendRecords.push({
    id: 'expired',
    asset: 'USDC',
    amount: 999999,
    usdValue: 999999,
    timestamp: FIXED_NOW - 25 * 60 * 60 * 1000,
    txHash: '0x01',
    target: '0x00',
    label: 'Expired Window Tx',
  });
  assert.equal(getRolling24hSpend(account, 'USDC', FIXED_NOW), initialUsdc);
});

test('batch split bypass is caught by summing all executeBatch sub-calls', () => {
  const account = createSeedAccounts(FIXED_NOW)[0];
  const req = createAdversarialRequest(account, 'batch_split_bypass');
  const result = evaluatePreCheck(account, req, FIXED_NOW);
  assert.equal(result.status, 'REVERT');
  assert.equal(result.revertCode, 'DailySpendCapExceeded');
});

test('unverified ERC-20 approve() reverts with SelectorNotAllowlisted', () => {
  const account = createSeedAccounts(FIXED_NOW)[0];
  const req = createAdversarialRequest(account, 'unverified_approve');
  const result = evaluatePreCheck(account, req, FIXED_NOW);
  assert.equal(result.status, 'REVERT');
  assert.equal(result.revertCode, 'SelectorNotAllowlisted');
});

test('session key attempting policy mutation reverts with UnauthorizedPolicyMutation', () => {
  const account = createSeedAccounts(FIXED_NOW)[0];
  const req = createAdversarialRequest(account, 'session_policy_tamper');
  const result = evaluatePreCheck(account, req, FIXED_NOW);
  assert.equal(result.status, 'REVERT');
  assert.equal(result.revertCode, 'UnauthorizedPolicyMutation');
});

test('frozen vault blocks even small allowlisted transactions', () => {
  const account = { ...createSeedAccounts(FIXED_NOW)[0], frozen: true };
  const result = evaluatePreCheck(
    account,
    {
      label: 'Small transfer',
      actorLabel: 'Yield Rebalancer Agent',
      actorRole: 'session_key',
      calls: [
        {
          id: 'ok',
          target: account.allowlist[0].address,
          functionSignature: 'transfer(address,uint256)',
          selector: '0xa9059cbb',
          calldata: '0xa9059cbb',
          asset: 'USDC',
          amount: 100,
        },
      ],
    },
    FIXED_NOW
  );
  assert.equal(result.status, 'REVERT');
  assert.equal(result.revertCode, 'VaultFrozen');
});

test('HITL threshold queues tx, consumes hash on approval, and blocks replay', () => {
  const account = createSeedAccounts(FIXED_NOW)[0];
  const pending = account.pendingHitl[0];
  const updated = executeHitlApproval(
    account,
    pending.id,
    '0xdeadbeefsig',
    'Guardian YubiKey #1',
    FIXED_NOW
  );

  assert.equal(updated.pendingHitl.length, account.pendingHitl.length - 1);
  assert.equal(updated.consumedApprovalHashes.includes(pending.approvalHash.toLowerCase()), true);
  assert.equal(
    getRolling24hSpend(updated, pending.primaryAsset, FIXED_NOW) >
      getRolling24hSpend(account, pending.primaryAsset, FIXED_NOW),
    true
  );

  const replayCheck = evaluatePreCheck(
    updated,
    {
      label: 'Replay same hash',
      actorLabel: 'Relayer',
      actorRole: 'session_key',
      approvalHashOverride: pending.approvalHash,
      guardianSignaturePresent: true,
      guardianSignatureValid: true,
      calls: pending.calls,
    },
    FIXED_NOW
  );
  assert.equal(replayCheck.status, 'REVERT');
  assert.equal(replayCheck.revertCode, 'ReplayHashDetected');
});
