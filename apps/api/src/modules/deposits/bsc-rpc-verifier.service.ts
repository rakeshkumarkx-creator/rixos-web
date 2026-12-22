import { BadRequestException, Injectable } from '@nestjs/common';
import { MAX_DECIMAL_18_4_SCALED, formatUsdt4 } from '../double-entry/double-entry.types';

export const BEP20_TRANSFER_TOPIC =
  '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';

const WEI_PER_UNIT_4 = 10n ** 14n; // 18 decimals -> 4 decimals

export interface EvmLog {
  address: string;
  topics: string[];
  data: string;
  logIndex: string;
  blockNumber: string;
  blockHash: string;
  transactionHash?: string;
}

export interface IncomingBep20Transfer {
  txHash: string;
  logIndex: number;
  blockNumber: bigint;
  blockHash: string;
  fromAddress: string;
  toAddress: string;
  amountUsdt: string;
}

export interface EvmReceipt {
  status: string;
  blockNumber: string;
  blockHash: string;
  logs: EvmLog[];
}

export type RpcCallFn = <T = unknown>(
  rpcUrl: string,
  method: string,
  params: unknown[],
) => Promise<T>;

export interface VerifiedBep20Transfer {
  txHash: string;
  logIndex: number;
  blockNumber: bigint;
  blockHash: string;
  fromAddress: string;
  toAddress: string;
  amountUsdt: string;
  confirmations: number;
}

@Injectable()
export class BscRpcVerifierService {
  // Public BSC endpoints can reject requests (HTTP 403/429, archive-token or
  // rate-limit errors) — e.g. bsc-rpc.publicnode.com refuses
  // eth_getTransactionReceipt for older blocks without a personal token,
  // which silently stalled every real deposit verification. Fall back to
  // other public endpoints before giving up.
  private static readonly FALLBACK_RPC_URLS = [
    'https://bsc-dataseed.binance.org',
    'https://bsc-dataseed1.defibit.io',
    'https://bsc-dataseed1.ninicoin.io',
    // publicnode serves eth_getLogs well but refuses older receipts without
    // a token, so it stays last: dataseed endpoints reject getLogs with
    // "limit exceeded" and fall through to it, receipts succeed earlier.
    'https://bsc-rpc.publicnode.com',
  ];

  private rpcCallFn: RpcCallFn = async <T>(
    rpcUrl: string,
    method: string,
    params: unknown[],
  ): Promise<T> => {
    const urls = [...new Set([rpcUrl, ...BscRpcVerifierService.FALLBACK_RPC_URLS])];
    let lastError = 'Unknown BSC RPC error';
    for (const url of urls) {
      let res: Response;
      try {
        res = await fetch(url, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
        });
      } catch (err) {
        lastError = err instanceof Error ? err.message : String(err);
        continue;
      }
      if (!res.ok) {
        lastError = `BSC RPC HTTP error: ${res.status}`;
        if (res.status === 403 || res.status === 429 || res.status >= 500) continue;
        throw new BadRequestException(lastError);
      }
      const payload = (await res.json()) as { result?: T; error?: { message?: string } };
      if (payload.error) {
        const message = payload.error.message ?? 'Unknown RPC error';
        lastError = `BSC RPC error: ${message}`;
        if (/archive|personal token|rate|too many|unauthori[sz]ed|limit exceeded/i.test(message)) continue;
        throw new BadRequestException(lastError);
      }
      return payload.result as T;
    }
    throw new BadRequestException(lastError);
  };

  setRpcCallForTesting(fn: RpcCallFn): void {
    this.rpcCallFn = fn;
  }

  async verifyTransferToCompanyWallet(params: {
    rpcUrl: string;
    expectedChainId: number;
    usdtContractAddress: string;
    companyDepositWalletAddress: string;
    txHash: string;
    preferredLogIndex?: number | null;
  }): Promise<{
    confirmed: boolean;
    confirmations: number;
    transfer: VerifiedBep20Transfer;
  }> {
    const chainHex = await this.rpcCallFn<string>(params.rpcUrl, 'eth_chainId', []);
    const chainId = Number.parseInt(chainHex, 16);
    if (chainId !== params.expectedChainId) {
      throw new BadRequestException(
        `BSC RPC chainId mismatch: expected ${params.expectedChainId}, got ${chainId}.`,
      );
    }

    const receipt = await this.rpcCallFn<EvmReceipt | null>(
      params.rpcUrl,
      'eth_getTransactionReceipt',
      [params.txHash],
    );

    if (!receipt) {
      throw new BadRequestException('Transaction receipt not found on BSC yet.');
    }

    if (receipt.status !== '0x1') {
      throw new BadRequestException('On-chain transaction reverted (status !== 0x1).');
    }

    const latestBlockHex = await this.rpcCallFn<string>(params.rpcUrl, 'eth_blockNumber', []);
    const latestBlock = BigInt(latestBlockHex);
    const txBlock = BigInt(receipt.blockNumber);
    const confirmations = latestBlock >= txBlock ? Number(latestBlock - txBlock + 1n) : 0;

    // Reorg safety: verify canonical blockHash at txBlock matches receipt.blockHash
    const canonicalBlock = await this.rpcCallFn<{ hash?: string } | null>(
      params.rpcUrl,
      'eth_getBlockByNumber',
      [receipt.blockNumber, false],
    );
    if (
      !canonicalBlock?.hash ||
      canonicalBlock.hash.toLowerCase() !== receipt.blockHash.toLowerCase()
    ) {
      throw new BadRequestException('Block hash mismatch detected (possible chain reorg).');
    }

    const targetContract = params.usdtContractAddress.toLowerCase();
    const targetWallet = params.companyDepositWalletAddress.toLowerCase();

    const matchingLogs = receipt.logs.filter((log) => {
      if (log.address.toLowerCase() !== targetContract) return false;
      if (!Array.isArray(log.topics) || log.topics.length < 3) return false;
      if (log.topics[0].toLowerCase() !== BEP20_TRANSFER_TOPIC) return false;
      const toAddr = this.topicToAddress(log.topics[2]);
      return toAddr.toLowerCase() === targetWallet;
    });

    if (matchingLogs.length === 0) {
      throw new BadRequestException(
        'No BEP-20 USDT Transfer event to the configured Company Deposit Wallet found in txHash.',
      );
    }

    let selectedLog: EvmLog | undefined;
    if (params.preferredLogIndex !== undefined && params.preferredLogIndex !== null) {
      selectedLog = matchingLogs.find(
        (l) => Number.parseInt(l.logIndex, 16) === params.preferredLogIndex,
      );
      if (!selectedLog) {
        throw new BadRequestException(
          `No matching Transfer log found for logIndex ${String(params.preferredLogIndex)}.`,
        );
      }
    } else {
      if (matchingLogs.length > 1) {
        throw new BadRequestException(
          'Multiple USDT Transfer events to Company Wallet found in txHash; logIndex is required.',
        );
      }
      selectedLog = matchingLogs[0];
    }

    const weiAmount = BigInt(selectedLog.data);
    if (weiAmount % WEI_PER_UNIT_4 !== 0n) {
      throw new BadRequestException(
        'USDT Transfer amount has precision finer than 4 decimal places; manual review required to prevent truncation.',
      );
    }
    const scaled4 = weiAmount / WEI_PER_UNIT_4;
    if (scaled4 <= 0n || scaled4 > MAX_DECIMAL_18_4_SCALED) {
      throw new BadRequestException('USDT Transfer amount is out of supported range.');
    }

    return {
      confirmed: true,
      confirmations,
      transfer: {
        txHash: params.txHash.toLowerCase(),
        logIndex: Number.parseInt(selectedLog.logIndex, 16),
        blockNumber: txBlock,
        blockHash: receipt.blockHash.toLowerCase(),
        fromAddress: this.topicToAddress(selectedLog.topics[1]).toLowerCase(),
        toAddress: this.topicToAddress(selectedLog.topics[2]).toLowerCase(),
        amountUsdt: formatUsdt4(scaled4),
        confirmations,
      },
    };
  }

  /**
   * Finds recent USDT Transfer logs into the company deposit wallet so the
   * deposits service can auto-detect incoming payments (no member-submitted
   * txHash needed). Amount precision finer than 4 decimals is skipped.
   */
  async findTransfersToCompanyWallet(params: {
    rpcUrl: string;
    expectedChainId: number;
    usdtContractAddress: string;
    companyDepositWalletAddress: string;
    blocksBack: number;
  }): Promise<IncomingBep20Transfer[]> {
    const chainHex = await this.rpcCallFn<string>(params.rpcUrl, 'eth_chainId', []);
    if (Number.parseInt(chainHex, 16) !== params.expectedChainId) return [];
    const latestHex = await this.rpcCallFn<string>(params.rpcUrl, 'eth_blockNumber', []);
    const latest = BigInt(latestHex);
    const back = BigInt(Math.max(1, Math.min(params.blocksBack, 500)));
    const fromBlock = latest >= back ? latest - back + 1n : 0n;
    const toTopic =
      '0x' + params.companyDepositWalletAddress.toLowerCase().replace(/^0x/, '').padStart(64, '0');
    const logs = await this.rpcCallFn<EvmLog[]>(
      params.rpcUrl,
      'eth_getLogs',
      [{
        fromBlock: '0x' + fromBlock.toString(16),
        toBlock: '0x' + latest.toString(16),
        address: params.usdtContractAddress,
        topics: [BEP20_TRANSFER_TOPIC, null, toTopic],
      }],
    );
    const targetContract = params.usdtContractAddress.toLowerCase();
    const targetWallet = params.companyDepositWalletAddress.toLowerCase();
    const out: IncomingBep20Transfer[] = [];
    for (const log of logs ?? []) {
      if (!log.transactionHash) continue;
      if (log.address.toLowerCase() !== targetContract) continue;
      if (!Array.isArray(log.topics) || log.topics.length < 3) continue;
      if (log.topics[0].toLowerCase() !== BEP20_TRANSFER_TOPIC) continue;
      const toAddr = this.topicToAddress(log.topics[2]).toLowerCase();
      if (toAddr !== targetWallet) continue;
      let wei: bigint;
      try { wei = BigInt(log.data); } catch { continue; }
      if (wei % WEI_PER_UNIT_4 !== 0n) continue;
      const scaled4 = wei / WEI_PER_UNIT_4;
      if (scaled4 <= 0n || scaled4 > MAX_DECIMAL_18_4_SCALED) continue;
      out.push({
        txHash: log.transactionHash.toLowerCase(),
        logIndex: Number.parseInt(log.logIndex, 16),
        blockNumber: BigInt(log.blockNumber),
        blockHash: log.blockHash.toLowerCase(),
        fromAddress: this.topicToAddress(log.topics[1]).toLowerCase(),
        toAddress: toAddr,
        amountUsdt: formatUsdt4(scaled4),
      });
    }
    out.sort((a, b) => (a.blockNumber === b.blockNumber ? a.logIndex - b.logIndex : a.blockNumber < b.blockNumber ? -1 : 1));
    return out;
  }

  /**
   * Verifies a company payout transfer: receipt must exist, succeed, and contain
   * a USDT Transfer to the expected recipient for exactly the expected amount.
   * Used by manual withdrawal payout (admin sends from an external hot wallet,
   * then records the hash); deposit verification above remains unchanged.
   */
  async verifyPayoutTransfer(params: {
    rpcUrl: string;
    expectedChainId: number;
    usdtContractAddress: string;
    txHash: string;
    expectedToAddress: string;
    expectedAmountUsdt: string;
  }): Promise<{ logIndex: number }> {
    const chainHex = await this.rpcCallFn<string>(params.rpcUrl, 'eth_chainId', []);
    const chainId = Number.parseInt(chainHex, 16);
    if (chainId !== params.expectedChainId) {
      throw new BadRequestException(
        `BSC RPC chainId mismatch: expected ${params.expectedChainId}, got ${chainId}.`,
      );
    }
    const receipt = await this.rpcCallFn<EvmReceipt | null>(params.rpcUrl, 'eth_getTransactionReceipt', [
      params.txHash,
    ]);
    if (!receipt) {
      throw new BadRequestException('Payout transaction receipt not found on BSC yet.');
    }
    if (receipt.status !== '0x1') {
      throw new BadRequestException('Payout transaction reverted on-chain (status !== 0x1).');
    }
    const targetContract = params.usdtContractAddress.toLowerCase();
    const targetWallet = params.expectedToAddress.toLowerCase();
    const expectedScaled = BigInt(Math.round(Number(params.expectedAmountUsdt) * 10_000));
    const match = (receipt.logs ?? []).find((log) => {
      if (log.address.toLowerCase() !== targetContract) return false;
      if (!Array.isArray(log.topics) || log.topics.length < 3) return false;
      if (log.topics[0].toLowerCase() !== BEP20_TRANSFER_TOPIC) return false;
      if (this.topicToAddress(log.topics[2]).toLowerCase() !== targetWallet) return false;
      const wei = BigInt(log.data);
      return wei % WEI_PER_UNIT_4 === 0n && wei / WEI_PER_UNIT_4 === expectedScaled;
    });
    if (!match) {
      throw new BadRequestException(
        'No USDT payout Transfer to the member wallet for the payable amount found in this transaction hash.',
      );
    }
    return { logIndex: Number.parseInt(match.logIndex, 16) };
  }

  private topicToAddress(topic: string): string {
    const clean = topic.toLowerCase().replace(/^0x/, '');
    if (clean.length < 40) {
      throw new BadRequestException('Invalid EVM address topic in Transfer log.');
    }
    return `0x${clean.slice(-40)}`;
  }
}
